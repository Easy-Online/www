"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");

const originalLoad=require("node:module")._load;
const Module=require("node:module");
Module._load=function(request,parent,isMain){
  if(request==="@azure/functions") return {app:{http(){}}};
  if(request==="@azure/data-tables") return {TableClient:{fromConnectionString(){throw new Error("not used in unit tests")}}};
  return originalLoad(request,parent,isMain);
};
process.env.EASYFILE_LOGISTICS_DRIVER_TOKEN_SECRET="0123456789012345678901234567890123456789";
const h=require("../src/functions/logistics");
Module._load=originalLoad;

test("normalizes bookings and limits public tracking fields",()=>{
  const e=h.normalizeBooking({id:"b1",bookingNo:"LOG-1",trackingNo:"TRK-1",status:"In Transit",customer:"Acme",deliveryAddress:"Private destination",carrierCost:123,customerCharge:456},"default");
  const full=h.fullBooking(e);
  const pub=h.publicBooking(e);
  assert.equal(full.carrierCost,123);
  assert.equal(pub.bookingNo,"LOG-1");
  assert.equal(pub.customer,"Acme");
  assert.equal("carrierCost" in pub,false);
  assert.equal("customerCharge" in pub,false);
});

test("driver session tokens are signed and expiry is enforced",()=>{
  const token=h.signDriverToken({sub:"driver-1",workspace:"default",scope:"driver",exp:Math.floor(Date.now()/1000)+300});
  const payload=h.verifyDriverToken(token);
  assert.equal(payload.sub,"driver-1");
  assert.equal(payload.scope,"driver");
  assert.equal(h.verifyDriverToken(token+"tamper"),null);
});

test("expired driver token is rejected",()=>{
  const token=h.signDriverToken({sub:"driver-1",workspace:"default",scope:"driver",exp:Math.floor(Date.now()/1000)-1});
  assert.equal(h.verifyDriverToken(token),null);
});

test("workspace is sanitized and bounded",()=>{
  const req={headers:new Map([["x-easy-logistics-workspace","Acme / Gauteng !"]])};
  assert.equal(h.workspace(req),"Acme---Gauteng--");
});

test("table names reject invalid values",()=>{
  assert.equal(h.safeTableName("EasyFileLogisticsBookings"),"EasyFileLogisticsBookings");
  assert.equal(h.safeTableName("bad-name"),"EasyFileLogisticsBookings");
});

test("bounded JSON rejects malformed and oversized requests",async()=>{
  const bad={headers:new Map(),text:async()=>"{bad"};
  await assert.rejects(h.readJson(bad),e=>e.statusCode===400);
  const huge={headers:new Map([["content-length",String(200000)]]),text:async()=>{throw new Error("should not read")}};
  await assert.rejects(h.readJson(huge),e=>e.statusCode===413);
});
