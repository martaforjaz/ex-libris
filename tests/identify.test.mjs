import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const demo=[{a:'Jane Austen',t:'Persuasion',names:['Jane Austen']}]
function recognize(passes, data=demo) {
  const env=vm.createContext({data, references:{},plain:s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),clean:s=>s.replace(/\s+/g,' ').trim()})
  for(const f of ['recognize','identify'])vm.runInContext(readFileSync(new URL('../public/'+f+'.js',import.meta.url),'utf8'),env)
  const shots=passes.map(rows=>({height:1000,lines:rows.map((text,n)=>({text,conf:95,x:10,y:100+n*290,w:350,h:n?33:75}))}))
  const result=env.CoverReader.resolve(shots,data,{},env.coverFields,env.fromCaps)
  return JSON.parse(JSON.stringify(result))
}
test('exact catalog match retains the author',()=>{
  const result=recognize([['PERSUASION','JANE AUSTEN']])
  assert.equal(result.t,'Persuasion')
  assert.equal(result.a,'Jane Austen')
})
test('an explicit byline overrides a conflicting author in the catalog',()=>{
  const result=recognize([['Persuasion','By Jane Smith']])
  assert.equal(result.a,'Jane Smith')
  assert.equal(result.t,'Persuasion')
  assert.equal(result.matched,false)
})
test('separate author fields survive a broken title',()=>{
  const result=recognize([['JON REED | MARY HARRISON']])
  assert.equal(result.a,'Jon Reed')
  assert.deepEqual(result.coauthors,['Mary Harrison'])
  assert.ok(!result.t)
})
test('empty or inconsistent evidence does not invent a book',()=>{
  assert.ok(!recognize([[]]).t)
  assert.ok(!recognize([['Part'],['Other']]).t)
})
test('a stored coauthor is retained for an exact match',()=>{
  const a='Jon Reed', t='The Winter Garden', b='Mary Harrison'
  const result=recognize([[t,a]], [{a,t,names:[a,b]}])
  assert.deepEqual(result.coauthors,[b])
})
