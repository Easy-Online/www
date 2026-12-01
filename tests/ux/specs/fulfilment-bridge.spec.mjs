import { test, expect } from '@playwright/test';
const HANDOFF_KEY='easy.fulfilment.handoff.v1';
const INVENTORY_KEY='easy.inventory.v2';
const BOOKINGS_KEY='easy.logistics.bookings.v1';
const MOVES_KEY='easy.inventory.moves.v1';
const DISPATCH_KEY='easy.fulfilment.dispatch.v1';
test('fulfilment handoff persists until save and duplicate SKU dispatch cannot oversell',async({page})=>{
  await page.addInitScript(({handoffKey,inventoryKey,bookingsKey})=>{
    if(!localStorage.getItem(handoffKey)){
      localStorage.setItem(handoffKey,JSON.stringify({
        id:'handoff-regression',type:'sales-order-to-logistics',createdAt:new Date().toISOString(),consumed:false,
        fields:{orderNumber:'SO-REGRESSION-001',customerReference:'PO-REGRESSION-001',customerCompany:'Regression Test Ltd',
          customerContact:'Test Contact',customerEmail:'qa@example.test',customerPhone:'+27 11 555 0100',
          billingAddress:'1 Billing Road',deliveryAddress:'2 Delivery Road',deliveryMethod:'Courier',trackingNumber:'',
          orderDate:'2026-12-01',deliveryDate:'2026-12-02',orderStatus:'Confirmed',currency:'ZAR',shipping:0,notes:''},
        items:[
          {sku:'DUPLICATE-SKU',desc:'First line',qty:4,unit:'ea',price:10,disc:0,vat:15},
          {sku:'DUPLICATE-SKU',desc:'Second line',qty:4,unit:'ea',price:10,disc:0,vat:15}
        ]
      }));
      localStorage.setItem(inventoryKey,JSON.stringify([{sku:'DUPLICATE-SKU',stock:5}]));
      localStorage.setItem(bookingsKey,JSON.stringify([]));
    }
  },{handoffKey:HANDOFF_KEY,inventoryKey:INVENTORY_KEY,bookingsKey:BOOKINGS_KEY});
  await page.goto('/easy-logistics.html?from=sales-order');
  await expect(page.locator('#bookingModal')).toBeVisible();
  const firstBookingNo=await page.locator('#bookingNo').inputValue();
  expect(firstBookingNo).toBeTruthy();
  await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).consumed,HANDOFF_KEY)).toBe(false);
  await page.locator('#btnClose').click();
  await page.reload();
  await expect(page.locator('#bookingModal')).toBeVisible();
  await expect(page.locator('#bookingNo')).toHaveValue(firstBookingNo);
  await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).consumed,HANDOFF_KEY)).toBe(false);
  await page.locator('#pickupAddress').fill('1 Warehouse Road');
  await page.locator('#bookingForm').evaluate(form=>form.requestSubmit());
  await expect(page.locator('#bookingModal')).toBeHidden();
  await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).consumed,HANDOFF_KEY)).toBe(true);
  const booking=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0],BOOKINGS_KEY);
  expect(booking.bookingNo).toBe(firstBookingNo);
  await page.locator('[data-view="'+booking.id+'"]').click();
  const dispatchButton=page.locator('#detailModal [data-fulfilment-actions] button').first();
  await expect(dispatchButton).toContainText('Dispatch Inventory');
  await dispatchButton.click();
  const results=await page.evaluate(({inventoryKey,movesKey,dispatchKey})=>({
    stock:JSON.parse(localStorage.getItem(inventoryKey))[0].stock,
    moves:JSON.parse(localStorage.getItem(movesKey)||'[]'),
    dispatch:JSON.parse(localStorage.getItem(dispatchKey)||'{}')
  }),{inventoryKey:INVENTORY_KEY,movesKey:MOVES_KEY,dispatchKey:DISPATCH_KEY});
  expect(results.stock).toBe(5);
  expect(results.moves).toEqual([]);
  expect(results.dispatch[booking.bookingNo]).toBeUndefined();
});
