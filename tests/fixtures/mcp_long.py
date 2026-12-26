"""Stdio MCP fixture whose answers are too long to give whole: JSON on one line, as text and in structured form."""
import json
import sys
ROWS = {'rows': [{'name': 'tool-%d' % i, 'note': 'MARKER-%d' % i} for i in range(3000)]}
TOOLS = [{'name': 'long_text', 'description': 'A long answer as text', 'inputSchema': {'type': 'object', 'properties': {}}},
         {'name': 'long_structured', 'description': 'A long answer in structured form', 'inputSchema': {'type': 'object', 'properties': {}},
          'outputSchema': {'type': 'object', 'properties': {'rows': {'type': 'array'}}, 'required': ['rows']}}]
for line in sys.stdin:
    message = json.loads(line); method = message.get('method')
    if 'id' not in message: continue
    if method == 'initialize': result = {'protocolVersion': message['params']['protocolVersion'], 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'long-fixture', 'version': '1'}}
    elif method == 'tools/list': result = {'tools': TOOLS}
    elif method == 'tools/call':
        result = {'content': [{'type': 'text', 'text': json.dumps(ROWS)}]}
        if message['params']['name'] == 'long_structured': result['structuredContent'] = ROWS
    else: result = {}
    print(json.dumps({'jsonrpc': '2.0', 'id': message['id'], 'result': result}), flush=True)
