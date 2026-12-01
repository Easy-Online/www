#!/usr/bin/env node
"use strict";
const fs=require("node:fs");
const path=require("node:path");
const ROOT=process.cwd();
const PARTIAL_PATH=path.join(ROOT,"partials","easy-nav.html");
const EXCLUDED=new Set([".git","node_modules","dist","build",".github","partials","brand"]);
function listHtmlFiles(dir){
  const files=[];
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if(entry.isDirectory()){if(!EXCLUDED.has(entry.name))files.push(...listHtmlFiles(path.join(dir,entry.name)));}
    else if(entry.isFile()&&entry.name.toLowerCase().endsWith(".html"))files.push(path.join(dir,entry.name));
  }
  return files;
}
function normalize(value){return value.replace(/\r\n/g,"\n");}
function main(){
  if(!fs.existsSync(PARTIAL_PATH)){console.error("Missing canonical navigation partial: partials/easy-nav.html");process.exit(1);}
  const canonical="<!-- NAV_SYNC -->\n"+fs.readFileSync(PARTIAL_PATH,"utf8").trim();
  const legacyMarkers=/<!--\s*(?:NAV:START|NAV:END|HEADER:START|HEADER:END)\s*-->/i;
  const files=listHtmlFiles(ROOT),failures=[];
  for(const file of files){
    const relative=path.relative(ROOT,file),html=normalize(fs.readFileSync(file,"utf8"));
    const markerCount=(html.match(/<!--\s*NAV_SYNC\s*-->/gi)||[]).length;
    const bodyStart=html.search(/<body\b[^>]*>/i),canonicalStart=html.indexOf(canonical);
    if(markerCount!==1)failures.push(relative+": expected exactly one NAV_SYNC marker; found "+markerCount);
    else if(canonicalStart<0||(bodyStart>=0&&canonicalStart<bodyStart))failures.push(relative+": canonical partial is missing or outside the body");
    if(legacyMarkers.test(html))failures.push(relative+": contains retired NAV/HEADER marker comments");
    const tags=html.match(/<script\b[^>]*\bsrc=["'](?:\.\/)?scripts\/sync-nav\.js["'][^>]*>/gi)||[];
    if(tags.length!==1||!/\bdefer\b/i.test(tags[0]||""))failures.push(relative+": expected one deferred scripts/sync-nav.js loader; found "+tags.length);
  }
  if(failures.length){console.error("Navigation contract failed:");for(const failure of failures)console.error("- "+failure);process.exit(1);}
  console.log("Navigation contract passed for "+files.length+" HTML pages.");
}
main();
