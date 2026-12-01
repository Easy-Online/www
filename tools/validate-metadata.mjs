#!/usr/bin/env node
// Enforces the metadata contract used by the static Pages deployment.
import fs from "node:fs";
import path from "node:path";
const ROOT=process.cwd();
const pages=fs.readdirSync(ROOT,{withFileTypes:true}).filter(e=>e.isFile()&&e.name.toLowerCase().endsWith(".html")).map(e=>e.name);
const checks=[
  ["title",/<title\b[^>]*>[\s\S]*?<\/title>/i],
  ["description",/<meta\b[^>]*name=["']description["']/i],
  ["canonical",/<link\b[^>]*rel=["'][^"']*\bcanonical\b[^"']*["']/i],
  ["og:type",/<meta\b[^>]*property=["']og:type["']/i],
  ["og:title",/<meta\b[^>]*property=["']og:title["']/i],
  ["og:description",/<meta\b[^>]*property=["']og:description["']/i],
  ["og:url",/<meta\b[^>]*property=["']og:url["']/i],
  ["og:image",/<meta\b[^>]*property=["']og:image["']/i],
  ["twitter:card",/<meta\b[^>]*name=["']twitter:card["']/i],
  ["twitter:title",/<meta\b[^>]*name=["']twitter:title["']/i],
  ["twitter:description",/<meta\b[^>]*name=["']twitter:description["']/i],
  ["twitter:image",/<meta\b[^>]*name=["']twitter:image["']/i]
];
const failures=[];
for(const page of pages){
  const html=fs.readFileSync(path.join(ROOT,page),"utf8");
  for(const [name,re] of checks)if(!re.test(html))failures.push(page+": missing "+name);
  const canonicalCount=(html.match(/<link\b[^>]*rel=["'][^"']*\bcanonical\b[^"']*["']/gi)||[]).length;
  if(canonicalCount!==1)failures.push(page+": expected one canonical link, found "+canonicalCount);
}
if(failures.length){console.error("Metadata contract failed:");for(const f of failures)console.error("- "+f);process.exit(1);}
console.log("Metadata contract passed for "+pages.length+" HTML pages.");
