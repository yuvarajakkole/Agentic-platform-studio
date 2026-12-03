from typing import Any, Optional
from pydantic import BaseModel, Field


class McpListToolsRequest(BaseModel):
    serverUrl: str
    transportType: str = Field(default="sse", pattern="^(sse|streamable-http)$")
    headers: dict[str, str] = Field(default_factory=dict)


class SaveConnectorRequest(BaseModel):
    """A connector the user wants to keep.

    The tool list is deliberately not accepted from the client: the server
    connects and discovers it, so what is stored is what the server actually
    exposes rather than what someone typed.
    """
    name: str
    url: str
    transportType: str = Field(default="sse", pattern="^(sse|streamable-http)$")
    description: str = ""
    headers: dict[str, str] = Field(default_factory=dict)


class AgentDocumentsRequest(BaseModel):
    agentId: str
    agentName: str
    domain: str = ""
    agenticJson: dict[str, Any] = Field(...)
    toolsJson: dict[str, Any] = Field(...)
    platformJson: dict[str, Any] = Field(...)


class ChatRequest(BaseModel):
    agentId: str
    message: str
    conversationId: str = ""
    # Client-generated id for this turn. Used to file the execution log so the
    # browser can ask for it again later; the client already needs a local id
    # for the optimistic message, so minting it there avoids a round trip.
    messageId: str = ""
    # Caller-supplied facts seeded into StateModel.data before the turn runs.
    # Lets a conversation open with context the user never typed — e.g. a campaign
    # email deep-link arriving with {"msisdn": ..., "campaign_offer_id": ...}.
    context: dict[str, Any] = Field(default_factory=dict)


class ChatResponse(BaseModel):
    reply: str
    conversationId: str
    useCase: str = ""
    status: str = ""


class LLMModelConfig(BaseModel):
    id: str
    name: str
    modelId: str
    isActive: bool = True


class SaveLLMProviderRequest(BaseModel):
    providerId: str
    providerName: str
    isActive: bool = True
    apiKey: Optional[str] = None
    models: list[LLMModelConfig] = Field(default_factory=list)


class TestConnectionRequest(BaseModel):
    providerId: str
