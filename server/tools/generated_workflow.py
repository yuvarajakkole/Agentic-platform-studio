from langgraph.graph import StateGraph, END
from tools.tools_map import *
from vizuallib.models import StateModel
from vizuallib.tools.runtime import call_tool as _viz_call, state_value as _viz_state
import json

def node_1_get_subscriber_balance(state):
    result = _viz_call('get_subscriber_balance', get_subscriber_balance, dict(msisdn='919876543210'))
    state.reply = json.dumps(result, default=str) if isinstance(result, (dict, list)) else str(result)
    return state

def node_2_return_data(state):
    return state

def build_workflow():
    graph = StateGraph(StateModel)

    graph.add_node("node_1_get_subscriber_balance", node_1_get_subscriber_balance)
    graph.add_node("node_2_return_data", node_2_return_data)
    
    graph.set_entry_point("node_1_get_subscriber_balance")
    
    graph.add_edge("node_1_get_subscriber_balance", "node_2_return_data")
    
    graph.add_edge("node_2_return_data", END)
    
    return graph.compile()