import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { scanSafeFiles } from "../../utils/safe-scan.mjs";

async function tree(t) {
  const temp=await mkdtemp(join(tmpdir(),"nyra-scan-fixture-"));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const root=join(temp,"source{fixture}");
  await mkdir(root,{recursive:true});
  for(const path of ["public/a.md","public/a.json","public/excluded.md","node_modules/pkg/info.json","secrets/example.json",".env.fixture.json","public/credentials.json","public/synthetic.pem","archive/unused.md","public/folder.md/content.json"]){
    const dir=path.substring(0,path.lastIndexOf("/"));
    if(dir)await mkdir(join(root,dir),{recursive:true});
    await writeFile(join(root,path),"synthetic fixture only");
  }
  await writeFile(join(temp,"outside.md"),"synthetic outside fixture");
  await symlink(join(temp,"outside.md"),join(root,"public","outside-link.md"));
  await symlink(join(root,"public","a.md"),join(root,"public","inside-link.md"));
  return root;
}

test("relative glob preserves literal braces in base path and isolates approved filenames",async t=>{
  const root=await tree(t);
  const files=await scanSafeFiles(root,["**/*.md","**/*.json","public/*.md","**/*.pem"],["**/excluded.md"]);
  assert.deepEqual(files.map(p=>relative(root,p).split(sep).join("/")),["public/a.json","public/a.md","public/folder.md/content.json"]);
});

test("rejects absolute, traversing, negated and brace-expanded caller patterns",async t=>{
  const root=await tree(t);
  for(const pattern of ["../*.md","/tmp/*.md","C:/private/*.md","**/../*.md","!**/*.json","**/*.{md,json}","../outside.md"]){
    await assert.rejects(scanSafeFiles(root,[pattern],[]),/relative|pattern/i);
  }
});
