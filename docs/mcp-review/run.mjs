import {handleMcpHttpRequest} from '../../mcp-server/dist/server.js';
import {DIAGRAM_WIDGET_HTML,PREVIEW_CANVAS_META_KEY} from '../../mcp-server/dist/ui/diagram-widget.js';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const round=process.argv[2] || 'initial';
mkdirSync(round,{recursive:true});
const cases=round === 'retrieval'
  ? [['Document retrieval', 'Index PDFs, retrieve passages and generate a grounded answer.', readFileSync('retrieval.mmd','utf8')]]
  : JSON.parse(readFileSync('cases.json'));
const results=[];
for(const [id,[label,userPrompt,mermaid,direction]] of cases.entries()){
 const response=await handleMcpHttpRequest(new Request('https://archdraw.test/api/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:id+1,method:'tools/call',params:{name:'generate_diagram',arguments:{label,userPrompt,mermaid,direction,publish:false,compactResponse:true}}})}));
 const {result}=await response.json();
 if(!result?._meta) throw Error(JSON.stringify(result));
 const graph=result._meta[PREVIEW_CANVAS_META_KEY];
 const {previewQuality}=result.structuredContent;
 console.log(label,graph.direction,previewQuality.hardViolations,previewQuality.crossings);
 results.push({label,previewQuality,direction:graph.direction,nodes:graph.nodes.length,edges:graph.edges.length});
 writeFileSync('/tmp/ad-view-'+id+'.html',DIAGRAM_WIDGET_HTML+'<script>window.postMessage('+JSON.stringify({method:'ui/notifications/tool-result',params:result}).replaceAll('<','\\u003c')+', "*")</script>');
}
writeFileSync(round+'/metrics.json',JSON.stringify(results,null,2));
