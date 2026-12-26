import test from 'node:test';import assert from 'node:assert/strict';import {mcpContext,mcpNotice,mcpNoticeStart} from '../app/mcp-exchange';
import type {McpConnection} from '../app/types';
const row=(id:string,name:string,status:string,enabled=true):McpConnection=>({id,name,enabled,transport:'http',address:'http://example.test/mcp',auth:'none',status,tools:0});
test('a chat is told why a connected server is down, and only then',()=>{
 const up=mcpContext([row('a','Editor','Connected'),row('b','Motion','Connecting…'),row('c','Mail','Not connected')],true);
 assert.doesNotMatch(up,/problem/);assert.match(up,/\{"id":"a","name":"Editor"\}/);
 const down=mcpContext([row('a','Editor','All connection attempts failed'),row('b','Motion','Connected'),row('c','Old','Sign-in needed.',false)],true);
 assert.match(down,/A server with a "problem" is down for that reason: when the work needs it, tell the user the reason\./);
 assert.match(down,/\{"id":"a","name":"Editor","problem":"All connection attempts failed"\},\{"id":"b","name":"Motion"\}\]/);
 assert.doesNotMatch(down,/Old/,'a server that is off is left out');
 assert.match(mcpContext([row('a','Editor','Service stopped')],false),/"problem":"Service stopped"/);
});
test('the chat line names each server whose tools did not load and why, and is empty when all loaded',()=>{
 const rows=[row('a','Editor','x'),row('b','Motion','x')];
 assert.equal(mcpNotice(rows,{}),'');
 assert.equal(mcpNotice(rows,{connection_a:'All connection attempts failed',connection_b:'Sign-in needed. Open Settings > MCP and press Sign in.',screen:'Desktop control is off'}),mcpNoticeStart+'Editor: All connection attempts failed. Motion: Sign-in needed. Open Settings > MCP and press Sign in. screen: Desktop control is off.');
});
