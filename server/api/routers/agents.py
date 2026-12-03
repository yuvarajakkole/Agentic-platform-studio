"""
Draft an agent from a sentence.

The Studio used to ask people to author an agent: name it, write its persona,
pick its stages, tick its tools, phrase its guardrails. That is a lot of blank
fields for someone who knows their business but not prompt engineering. This
turns the job around — describe the problem, and the model proposes the whole
configuration for review.

The only thing it is allowed to invent is language. Tools are chosen from the
caller's live catalogue and every choice is checked against that list before it
is returned, because a plausible-looking tool name that does not exist would
fail silently at the first real conversation.
"""

import json
import logging
import os
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from core.llm_keys import DEFAULT_GEMINI_MODEL, get_active_model, get_gemini_api_key

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/agents", tags=["agents"])

#: The voices offered in the UI. The model must pick one of these rather than
#: describing a tone in its own words, so the choice maps to a preset.
RESPONSE_STYLES = ["Professional", "Friendly", "Empathetic", "Technical", "Consultative"]

#: Keeps one runaway description from blowing up the prompt.
MAX_DESCRIPTION_CHARS = 4000
#: Enough tools for a real catalogue without an unbounded prompt.
MAX_TOOLS_IN_PROMPT = 120


class DraftTool(BaseModel):
    """One tool as the browser knows it, straight from the live catalogue."""
    name: str
    description: str = ""


class DraftRequest(BaseModel):
    description: str
    domain: str = "Telecom"
    # The caller's real tools. Empty is allowed: the draft then simply has no
    # tool matches, which the UI shows as work still to do.
    tools: List[DraftTool] = Field(default_factory=list)


class DraftCapability(BaseModel):
    label: str
    description: str = ""
    #: A tool name from the request, or None when nothing in the catalogue fits.
    tool: Optional[str] = None


class DraftResponse(BaseModel):
    understanding: str
    name: str
    capabilities: List[DraftCapability]
    requiredInfo: List[str]
    guardrails: List[str]
    responseStyle: str
    #: Tool names the model proposed that do not exist. Returned rather than
    #: hidden so the UI can say the catalogue may be incomplete.
    droppedTools: List[str] = Field(default_factory=list)


PROMPT = """You are helping a business analyst set up an AI customer-service agent.

They described what they need:
"{description}"

Industry: {domain}

These are the ONLY tools their systems currently expose. You may not use any other.
{tool_list}

Return a JSON object, and nothing else, with exactly these keys:

"understanding": One short paragraph, in plain business language, restating what
  this agent will do. Address it to the analyst ("This agent handles..."). No
  jargon, no mention of models, prompts or pipelines.

"name": A short name for the agent, 2-5 words, title case. No "AI" or "Bot".

"capabilities": 3-7 objects, each {{"label", "description", "tool"}}.
  - "label": 2-5 words, what it can do, written for a customer-facing spec sheet.
  - "description": one line of detail.
  - "tool": the exact name of the one tool from the list above that performs
    this, or null if none of them do. Do NOT invent a tool name. Leaving it null
    is correct and expected when the catalogue has no match — say null rather
    than forcing a poor fit.

"requiredInfo": 2-6 short labels for the facts the agent must collect from the
  customer before it can act, e.g. "Mobile Number", "Account ID". Title case.

"guardrails": 3-6 single-sentence rules the agent must never break, phrased as
  instructions ("Never expose customer PII."). Include anything the description
  implies about privacy, approvals or escalation.

"responseStyle": exactly one of {styles}.

Return only the JSON object."""


def _format_tools(tools: List[DraftTool]) -> str:
    if not tools:
        return "(none connected yet — every capability's tool must be null)"
    lines = []
    for tool in tools[:MAX_TOOLS_IN_PROMPT]:
        description = (tool.description or "").strip().replace("\n", " ")
        lines.append(f"- {tool.name}: {description[:200]}" if description else f"- {tool.name}")
    return "\n".join(lines)


def _extract_json(raw: str) -> Dict[str, Any]:
    """Pull the JSON object out of a model response.

    Models fence their JSON about half the time and occasionally add a sentence
    before it, so take the outermost braces rather than trusting the whole
    string to parse.
    """
    text = raw.strip()
    fenced = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.DOTALL)
    if fenced:
        text = fenced.group(1).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start == -1 or end <= start:
            raise
        return json.loads(text[start:end + 1])


def _clean_list(value: Any, limit: int) -> List[str]:
    if not isinstance(value, list):
        return []
    out = []
    for item in value:
        if isinstance(item, str) and item.strip():
            out.append(item.strip())
        if len(out) >= limit:
            break
    return out


def _build_response(payload: Dict[str, Any], tools: List[DraftTool]) -> DraftResponse:
    """Coerce the model's object into the response shape, discarding anything
    it made up.

    Everything here is defensive on purpose: this is the one place untrusted
    generated content crosses into the Studio's own config, and a bad field
    should degrade the draft rather than fail the request.
    """
    known = {tool.name for tool in tools}
    dropped: List[str] = []

    capabilities: List[DraftCapability] = []
    for item in payload.get("capabilities") or []:
        if not isinstance(item, dict):
            continue
        label = str(item.get("label") or "").strip()
        if not label:
            continue
        tool = item.get("tool")
        tool = tool.strip() if isinstance(tool, str) and tool.strip() else None
        if tool and tool not in known:
            # A tool that does not exist would look connected in the UI and
            # then fail on the first real conversation. Record and unset it.
            dropped.append(tool)
            tool = None
        capabilities.append(DraftCapability(
            label=label,
            description=str(item.get("description") or "").strip(),
            tool=tool,
        ))
        if len(capabilities) >= 8:
            break

    style = str(payload.get("responseStyle") or "").strip()
    if style not in RESPONSE_STYLES:
        style = "Professional"

    return DraftResponse(
        understanding=str(payload.get("understanding") or "").strip(),
        name=str(payload.get("name") or "").strip() or "New Agent",
        capabilities=capabilities,
        requiredInfo=_clean_list(payload.get("requiredInfo"), 8),
        guardrails=_clean_list(payload.get("guardrails"), 8),
        responseStyle=style,
        droppedTools=sorted(set(dropped)),
    )


async def _resolve_model() -> str:
    """Pick the model to draft with.

    The environment variable comes first because it is what the chat path
    actually runs on, so the two stay in step. The Settings record is consulted
    next, and both are treated as hints -- see _generate, which recovers from a
    stale id rather than failing the request.
    """
    from_env = os.environ.get("AI_AGENT_MODEL_NAME", "").strip()
    if from_env:
        return from_env
    return await get_active_model("gemini")


def _generate(prompt: str, api_key: str, model_id: str) -> str:
    """Run the prompt, falling back once if the configured model is gone.

    Model ids go stale -- this deployment had a preview id in its Settings that
    Google has since retired. Drafting an agent should not be the thing that
    breaks over it, so a not-found is retried on the known-good default.
    """
    import google.generativeai as genai
    genai.configure(api_key=api_key)

    # response_mime_type keeps the model from fencing its output; _extract_json
    # still copes if the provider ignores it.
    config = {"temperature": 0.2, "response_mime_type": "application/json"}

    def run(name: str) -> str:
        result = genai.GenerativeModel(name).generate_content(prompt, generation_config=config)
        return (result.text or "").strip()

    try:
        return run(model_id)
    except Exception as e:
        if "not found" not in str(e).lower() or model_id == DEFAULT_GEMINI_MODEL:
            raise
        logger.warning(
            "[Draft] Model %r is unavailable; falling back to %s", model_id, DEFAULT_GEMINI_MODEL
        )
        return run(DEFAULT_GEMINI_MODEL)


@router.post("/draft", response_model=DraftResponse)
async def draft_agent(body: DraftRequest):
    """Propose an agent configuration from a plain-language description."""
    description = (body.description or "").strip()
    if len(description) < 10:
        raise HTTPException(
            status_code=400,
            detail="Describe what the agent should do in a sentence or two.",
        )

    api_key = await get_gemini_api_key()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="No Gemini API key is configured. Add one in Settings, or set "
                   "GOOGLE_API_KEY in the server environment.",
        )
    model_id = await _resolve_model()

    prompt = PROMPT.format(
        description=description[:MAX_DESCRIPTION_CHARS],
        domain=body.domain or "General",
        tool_list=_format_tools(body.tools),
        styles=", ".join(RESPONSE_STYLES),
    )

    try:
        raw = _generate(prompt, api_key, model_id)
    except Exception as e:
        logger.error(f"[Draft] Generation failed: {e}", exc_info=True)
        raise HTTPException(status_code=502, detail=f"Could not reach the model: {e}")

    try:
        payload = _extract_json(raw)
    except (json.JSONDecodeError, ValueError) as e:
        logger.error(f"[Draft] Unparseable response: {e} | {raw[:400]}")
        raise HTTPException(
            status_code=502,
            detail="The model did not return a usable draft. Try rephrasing the description.",
        )

    response = _build_response(payload, body.tools)
    logger.info(
        f"[Draft] '{response.name}' | {len(response.capabilities)} capabilities, "
        f"{sum(1 for c in response.capabilities if c.tool)} matched to tools, "
        f"{len(response.droppedTools)} invented tool(s) discarded"
    )
    return response

REFINE_PROMPT = """You are adjusting an AI agent's configuration for a business analyst.

This is the agent as it stands:
{current}

These are the ONLY tools their systems expose. You may not use any other.
{tool_list}
{history}
The analyst now says:
"{instruction}"

Apply that change and return the COMPLETE updated configuration, in the same
JSON shape, with these keys: understanding, name, capabilities (each with
label, description, tool), requiredInfo, guardrails, responseStyle.

Rules:
- Change only what the instruction asks for. Everything else must come back
  exactly as it was, word for word.
- "tool" must be an exact name from the list above, or null. Never invent one.
- If the instruction adds a capability nothing can serve, include it with
  "tool": null rather than forcing a poor match.
- "responseStyle" must be one of {styles}.
{scope}
Return only the JSON object."""


class RefineRequest(BaseModel):
    #: The agent as the analyst currently sees it.
    draft: DraftResponse
    instruction: str
    domain: str = "Telecom"
    tools: List[DraftTool] = Field(default_factory=list)
    #: Which part of the agent the analyst was looking at, if any. Narrows the
    #: change so "make them shorter" edits the rules and not the name.
    section: Optional[str] = None
    #: Earlier instructions this session, oldest first, so follow-ups like
    #: "actually undo that" have something to refer to.
    previousInstructions: List[str] = Field(default_factory=list)


#: Maps a drawer to the field an instruction issued from it should touch.
SECTION_SCOPE = {
    "capabilities": "The analyst is editing the capability list, so confine the change to \"capabilities\".",
    "requiredInfo": "The analyst is editing the required information, so confine the change to \"requiredInfo\".",
    "guardrails": "The analyst is editing the rules, so confine the change to \"guardrails\".",
    "voice": "The analyst is editing the tone, so confine the change to \"responseStyle\".",
    "tools": "The analyst is editing tool selection, so confine the change to which tool each capability uses.",
    "understanding": "The analyst is editing the summary, so confine the change to \"understanding\".",
}


@router.post("/refine", response_model=DraftResponse)
async def refine_agent(body: RefineRequest):
    """Apply a plain-language change to an existing draft.

    Deliberately not an agent loop. There are no tools to call here -- this is
    one structured rewrite of a document the caller already holds -- so a
    tool-calling agent would add latency and failure modes for nothing. The
    draft itself carries the state; `previousInstructions` only exists so a
    follow-up can refer back to what was just asked.
    """
    instruction = (body.instruction or "").strip()
    if len(instruction) < 2:
        raise HTTPException(status_code=400, detail="Say what you would like changed.")

    api_key = await get_gemini_api_key()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="No Gemini API key is configured. Add one in Settings, or set "
                   "GOOGLE_API_KEY in the server environment.",
        )

    current = body.draft.model_dump(exclude={"droppedTools"})
    history = ""
    if body.previousInstructions:
        recent = chr(10).join(f"- {line}" for line in body.previousInstructions[-5:])
        history = (
            chr(10) + "Earlier changes they asked for, in order:" + chr(10)
            + recent + chr(10)
        )

    prompt = REFINE_PROMPT.format(
        current=json.dumps(current, indent=2)[:12000],
        tool_list=_format_tools(body.tools),
        history=history,
        instruction=instruction[:MAX_DESCRIPTION_CHARS],
        styles=", ".join(RESPONSE_STYLES),
        scope=SECTION_SCOPE.get(body.section or "", ""),
    )

    try:
        raw = _generate(prompt, api_key, await _resolve_model())
    except Exception as e:
        logger.error(f"[Refine] Generation failed: {e}", exc_info=True)
        raise HTTPException(status_code=502, detail=f"Could not reach the model: {e}")

    try:
        payload = _extract_json(raw)
    except (json.JSONDecodeError, ValueError) as e:
        logger.error(f"[Refine] Unparseable response: {e} | {raw[:400]}")
        raise HTTPException(
            status_code=502,
            detail="The model did not return a usable change. Try rephrasing.",
        )

    response = _build_response(payload, body.tools)
    logger.info(
        f"[Refine] section={body.section or 'all'} | {instruction[:60]!r} -> "
        f"{len(response.capabilities)} capabilities, {len(response.guardrails)} rules"
    )
    return response
