(() => {
  "use strict";
  const query=(selector,root=document)=>root.querySelector(selector);
  const queryAll=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
  const onReady=(callback)=>{
    if(typeof callback!=="function")return;
    if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",callback,{once:true});
    else callback();
  };
  window.EasySuiteUI=Object.freeze({query,queryAll,onReady});
})();
