import {test} from 'node:test'
import {generate} from './packages/orval/dist/index.mjs'
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
let counter=0
const root = mkdtempSync(resolve('packages/zod/rec-test-'))
const ref = name => ({$ref:'#/components/schemas/'+name})
const schemas = {
  Rec:{type:'object',required:['any'],properties:{any:{description:'x'},next:ref('Rec')}},
  Node:{type:'object',properties:{child:{allOf:[ref('Node')],default:{}}}},
}
const id=process.argv[2]
const obj=(properties,required=[])=>({type:'object',properties,required})
const n=ref('Node'), r=ref('Rec')
const def=(target=n)=>({allOf:[target],default:{}})
const any=obj({any:{description:'x'}},['any'])
const req=any=>obj({any,next:r},['any'])
const kind={type:'string',enum:['a','b']}
const count={type:'integer',default:1}
const nullable=key=>({[key]:[n,{type:'null'}],default:{}})
const counted=(field=count,child=def())=>obj({count:field,child},['count'])
const stringChild=k=>({[k]:[n,{type:'string'}],default:{}})
const wrapped=def(ref('MaybeNode'))
const mapped=id.startsWith('C25Format')
const required=id.startsWith('C25Required')
const field=mapped?'amount':'full_name'
const convertedChild={...(id.endsWith('Supply')?nullable('anyOf'):def()),default:{[field]:mapped?'42':'x'}}
const variants={
 C23StringAny:counted(count,stringChild('anyOf')),
 C23StringOne:counted(count,stringChild('oneOf')),
 C23Wrapped:counted(count,wrapped),
 C23RequiredStringAny:obj({child:stringChild('anyOf')},['child']),
 C23RequiredStringOne:obj({child:stringChild('oneOf')},['child']),
 C23RequiredWrapped:obj({child:wrapped},['child']),
 ...(id.startsWith('C25')&&{[id]:obj({[field]:{type:'string',...(mapped&&{format:'amount'})},child:convertedChild},required?[field]:[])}),
 C23Ref:counted(ref('Count')),
 C23All:counted({allOf:[ref('Count')]}),
 C23Any:counted({anyOf:[{type:'string'},ref('Count')]}),
 C23One:counted({oneOf:[{type:'string'},ref('Count')]}),
 C23Nullable:counted(count,nullable('anyOf')),
 C23OneNull:counted(count,nullable('oneOf')),
 C23Required:obj({child:nullable('anyOf')},['child']),
 C23RequiredOne:obj({child:nullable('oneOf')},['child']),
 C23Split:{allOf:[obj({count,child:{...n,default:{}}}),{type:'object',required:['count']}]},

 C23all:obj({child:def()},['child']),
 C23ref:obj({child:{...n,default:{}}},['child']),
 C23count:obj({count:{type:'integer',default:1},child:def()},['count']),
 C24all:req({allOf:[ref('AnyValue')]}),
 C24union:req({anyOf:[{type:'string'},ref('AnyValue')]}),
 C24rec:obj({child:{anyOf:[n,{}],default:{}}},['child']),
 desc:schemas.Rec,
 C20ref:obj({kind,child:{...n,default:{kind:'a'}}}),
 C20array:obj({kind,child:{type:'array',items:n,default:[{kind:'a'}]}}),
 C20tuple:obj({pair:{type:'array',prefixItems:[{type:'string'},{type:'number'}],minItems:2,maxItems:2},child:{...n,default:{pair:['x',1]}}}),
 C21strip:req({anyOf:[obj({a:{type:'string'}}),{}]}),
 C21convert:req({anyOf:[{type:'number'},{}]}),
 C22:req({default:1}),
 C22m:req({default:1}),
 C22ref:req(ref('AnyValue')),
 C18ref:req(ref('AnyValue')),
 C18all:req({allOf:[ref('AnyValue')]}),
 C18union:req({anyOf:[{type:'string'},{}]}),
 C18unionref:req({anyOf:[{type:'string'},ref('AnyValue')]}),
 C19map:obj({kids:{type:'object',additionalProperties:n,default:{a:{}}}}),
 C19catch:obj({kids:{type:'object',properties:{known:n},additionalProperties:n,default:{a:{}}}}),
 C19m:obj({kids:{type:'array',prefixItems:[n],minItems:1,maxItems:1,default:[{}]}}),
 C19tuple:obj({kids:{type:'array',prefixItems:[n],minItems:1,maxItems:1,default:[{}]}}),
 plain:any,
 C6:schemas.Node,
 C7:obj({child:def(ref('Other'))}),
 C8:obj({box:{...obj({child:def()}),default:{}}}),
 C9:{allOf:[obj({child:{...n,default:{}}}),obj({label:{type:'string'}})]},
 C10u:obj({child:{anyOf:[n,{type:'null'}],default:{}}}),
 C10a:obj({child:{type:'array',items:n,default:[{}]}}),
 C11:obj({nested:any,next:r}),
 C11m:obj({nested:any,next:r}),
 C12:obj({...any.properties,next:ref('Other')},['any']),
 C13:{allOf:[any,obj({next:r})]},
 C14:{...any,additionalProperties:r},
 C15:obj({child:{anyOf:[n,{type:'null'}],default:{child:null}}}),
}
const other=id.endsWith('Wrapped')?{MaybeNode:{anyOf:[n,{type:'null'}]}}:/^C23(Ref|All|Any|One)$/.test(id)?{Count:count}:id==='C22ref'||id.startsWith('C24')?{AnyValue:{default:1}}:id.startsWith('C18')?{AnyValue:{}}:id==='C7'?{Other:obj({child:def()})}:id==='C12'?{Other:obj({back:r})}:{}
async function check(name,client,version,variant) {
 const content = {'application/json':{schema:ref(name)}}
 const spec = {openapi:'3.1.0',info:{title:'Test',version:'1'},paths:{'/save':{post:{operationId:'save',requestBody:{required:true,content},responses:{200:{description:'ok',content}}}}},components:{schemas:{[name]:schemas[name],...other}}}
 const mcp = client==='mcp'
 const dir = [name,client,version,variant].join('-')+(version===3?counter++:'')
 const target = './'+dir+'/out.ts'
 try { await generate({input:{target:spec},output:{client,target,baseUrl:'http://localhost',...(mcp && {schemas:'./'+dir+'/models'}),override:{...(id.startsWith('C25')&&(mapped?{formatType:{amount:{type:'number',zod:{transform:'Number'}}}}:{namingConvention:{properties:'camelCase'}})),zod:{...(id==="C21convert" && {coerce:{body:true}}),version,variant,generateReusableSchemas:!mcp}}}},root,{throwOnError:true})
 }catch(error){
   if(!id.startsWith('C23Required')&&id!=='C23all'&&id!=='C23ref')throw error
   console.log('generation rejected',error.message)
   assert.match(error.message,/Recursive default at #\/components\/schemas\/Node > child has no finite value in Zod 3/)
   return
 }
 const file = resolve(root,mcp?dir+'/tool-schemas.zod.ts':target)
 const source = readFileSync(file,'utf8')
 console.log(source)
 if(!variants[id]) assert.match(source,new RegExp('\\b'+name+'\\b'))
 if(version===4) {
   assert.equal(source,readFileSync('golden-'+dir+'.txt','utf8'))
   if (name==='Node') {
     const {Node}=await import(file)
     try { console.log('Existing default behavior',Node.parse({})) }
     catch(e) { console.log('Existing default behavior',e.message) }
   }
   return
 }
 writeFileSync(file,source.replaceAll("from 'zod'","from 'zod/v3'"))
 if(id==='desc'){
   const {Rec}=await import(file)
   assert.equal(Rec.shape.any.description,'x')
   return
 }
 if(id.startsWith('C25') && process.argv[3]!=='types'){
   const {Node}=await import(file)
   const input={[field]:mapped?'5':'y'}
   const output=mapped?{amount:5}:{fullName:'y'}
   if(id.endsWith('Supply')){
     const supplied=Node.parse({...input,child:{...input,child:null}})
     console.log('supplied',supplied)
     assert.deepEqual(supplied,{...output,child:{...output,child:null}})
     return
   }
   if(required) assert.throws(()=>Node.parse({}),e=>{console.log('empty',e.message);return e.issues?.[0]?.path[0]==='full_name'})
   const parsed=Node.parse(required?input:{})
   console.log('parsed',parsed)
   assert.deepEqual(parsed,{...(required&&output),child:mapped?{amount:42}:{fullName:'x'}})
   return
 }
 if(/^C23.*(String|Wrapped)/.test(id)&&process.argv[3]==='supply'){
   const {Node}=await import(file)
   const child=id.endsWith('Wrapped')?null:'x'
   const supplied=Node.parse({child})
   console.log('supplied',supplied)
   assert.deepEqual(supplied,{...(!id.includes('Required')&&{count:1}),child})
   return
 }
 if(/^C2[34]/.test(id)&&process.argv[3]==='parse'){
   const schema=(await import(file))[name]
   if(['C23Nullable','C23OneNull'].includes(id))assert.deepEqual(schema.parse({child:null}),{count:1,child:null})
   const value=schema.parse({})
   if(/^C23Required(String|Wrapped)/.test(id))assert.fail('Expected named generation error, got '+JSON.stringify(value))
   console.log('parsed',value)
   if(name==='Rec'){
     assert.deepEqual(value,{any:1})
     assert.deepEqual(schema.parse({any:null}),{any:null})
   }else{
     assert.deepEqual(value,id==='C23count'||/^C23[A-Z]/.test(id)?{count:1,child:{count:1}}:{child:{}})
     if(id==='C24rec')assert.deepEqual(schema.parse({child:null}),{child:null})
   }
   return
 }
 if(id==='plain'){
   assert.match(source,/zod\.unknown\(\)\.describe\('x'\)/)
   assert.doesNotMatch(source,/zod\.custom/)
   return
 }
 if(id.startsWith('C21') && !process.argv[3]){
   const {Rec}=await import(file)
   const strip=id==='C21strip'
   assert.deepEqual(Rec.parse({any:strip?{a:'x',b:1}:'123'}),{any:strip?{a:'x'}:123})
   return
 }
 if(variants[id] && name==='Node' && !/^C2[0345]/.test(id)){
   const mod=await import(file)
   const value=(mcp?mod.SaveBody:mod.Node).parse({})
   console.log('parsed',value)
   const expected={C19map:{kids:{a:{}}},C19catch:{kids:{a:{}}},C19tuple:{kids:[{kids:[{}]}]},C19m:{kids:[{}]},C8:{box:{}},C10a:{child:[{}]},C15:{child:{child:null}}}
   assert.deepEqual(value,expected[id]??{child:{}})
   if(id==='C6') assert.deepEqual(mod.SaveResponse.parse({}),{child:{}})
 }
 execFileSync('node_modules/.bin/tsc',['--ignoreConfig','--strict','--skipLibCheck','--target','es2022','--module','esnext','--moduleResolution','bundler','--noEmit',file],{stdio:'inherit'})
 if(id.startsWith('C20') && process.argv[3]){
   const {Node}=await import(file)
   assert.deepEqual(Node.parse({}),{child:variants[id].properties.child.default})
 }
 if(id.startsWith('C22')||id.startsWith('C21')){
   const mod=await import(file)
   const Rec=mcp?mod.SaveBody:mod.Rec
   if(id.startsWith('C22')){
     assert.deepEqual(Rec.parse({next:{}}),{any:1,next:{any:1}})
     assert.deepEqual(Rec.parse({any:null}),{any:null})
   }
   else assert.equal(Rec.safeParse({}).success,false)
 }
 if(variants[id] && !id.startsWith('C18'))return
 if(name==='Rec') {
   const mod=await import(file)
   const rec=mcp ? mod.SaveBody : mod.Rec
   assert.equal(rec.safeParse({}).success,false)
   for(const any of [null,0,false,'',{},[]]) assert.deepEqual(rec.parse({any,next:{any}}),{any,next:{any}})
 }
 if(name==='Node') {
   const {Node}=await import(file)
   const child=schemas.Node.properties.child.default
   const first=Node.parse({})
   assert.deepEqual(first,{child})
   first.child.changed=true
   assert.deepEqual(Node.parse({}),{child})
   assert.deepEqual(Node.parse({child:{}}),{child:{child}})
   assert.equal(Node.safeParse({child:1}).success,false)
 }
}
try {
 if(variants[id]){
   const name=id==="plain"||id==="desc"||/^C24[au]/.test(id)||/^C2[12]/.test(id)||/^C1[1-48]/.test(id)?'Rec':'Node'
   schemas[name]=variants[id]
   const run=()=>check(name,id==='C22m'||id==='C6'||id==='C11m'||id==='C19m'?'mcp':'zod',3)
   await run()
 }else switch(process.argv[2]){
 case 'modern': for(const name in schemas) for(const variant of ['classic','mini']) await check(name,'zod',4,variant); break
 case 'defaults':
   for (const link of [{allOf:[ref('Node')]},ref('Node')]) {
     for (const value of [{},{child:{}}]) {
       schemas.Node.properties.child={...link,default:value}
       await test('Zod 3 parses the recursive child default once '+JSON.stringify(schemas.Node.properties.child),async()=>check('Node','zod',3))
     }
   }
   break
 default:
   for (const any of [{description:'x'}, {}, true]) {
     schemas.Rec.properties.any=any
     await check('Rec',process.argv[2],3)
   }
 }
} finally {rmSync(root,{recursive:true,force:true})}
