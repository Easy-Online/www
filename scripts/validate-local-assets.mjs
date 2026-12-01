#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const SKIP=new Set([".git",".github","node_modules","tests","referral-api","services","dist","build","_site","brand","partials"]);
function walk(dir){
  const files=[];
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if(entry.isDirectory()){if(!SKIP.has(entry.name))files.push(...walk(path.join(dir,entry.name)));}
    else if(entry.isFile())files.push(path.join(dir,entry.name));
  }
  return files;
}
function shouldSkip(reference){
  const value=reference.trim();
  return !value||value.startsWith("#")||value.startsWith("//")||/^(?:[a-z][a-z0-9+.-]*:)/i.test(value)||/[{}]/.test(value);
}
function resolveReference(reference,sourceFile){
  const clean=reference.trim().replace(/^["']|["']$/g,"");
  if(shouldSkip(clean))return null;
  let pathname=clean.split(/[?#]/,1)[0].trim();
  if(!pathname)return null;
  try{pathname=decodeURIComponent(pathname);}catch{}
  pathname=pathname.replace(/\\/g,"/");
  return path.resolve(pathname.startsWith("/")?ROOT:path.dirname(sourceFile),pathname);
}
function exists(candidate){
  if(!fs.existsSync(candidate))return false;
  if(!fs.statSync(candidate).isDirectory())return true;
  return fs.existsSync(path.join(candidate,"index.html"))||fs.existsSync(path.join(candidate,"index.htm"));
}
const missing=[];
function checkReference(reference,sourceFile){
  const candidate=resolveReference(reference,sourceFile);
  if(candidate&&!exists(candidate))missing.push(path.relative(ROOT,sourceFile)+" -> "+reference+" (expected "+path.relative(ROOT,candidate)+")");
}
function checkCss(css,file){
  const pattern=/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
  for(const match of css.matchAll(pattern))checkReference(match[1]??match[2]??match[3]??"",file);
}
const files=walk(ROOT);
for(const file of files){
  const ext=path.extname(file).toLowerCase();
  if(ext===".html"){
    const original=fs.readFileSync(file,"utf8");
    const source=original.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1\s*>/gi,(_match,tag,attrs)=>"<"+tag+attrs+">");
    const tagPattern=/<(a|area|link|script|img|source|video|audio|iframe|object|embed|form|use)\b[^>]*>/gi;
    for(const tag of source.matchAll(tagPattern)){
      const attrPattern=/\b(href|src|poster|data|action|xlink:href|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
      for(const attr of tag[0].matchAll(attrPattern)){
        const value=attr[2]??attr[3]??attr[4]??"";
        if(attr[1].toLowerCase()==="srcset"){for(const item of value.split(","))checkReference(item.trim().split(/\s+/)[0],file);}
        else checkReference(value,file);
      }
    }
    const inlineCss=original.match(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)||[];
    for(const block of inlineCss)checkCss(block,file);
  }
  if(ext===".css")checkCss(fs.readFileSync(file,"utf8"),file);
}
if(missing.length){
  console.error("Missing local asset/link references ("+missing.length+"):");
  for(const issue of missing.slice(0,100))console.error("- "+issue);
  if(missing.length>100)console.error("- ... "+(missing.length-100)+" more");
  process.exit(1);
}
console.log("Local asset/link validation passed for "+files.length+" source files.");
