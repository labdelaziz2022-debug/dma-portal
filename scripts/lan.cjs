const os=require('node:os');

function lanUrls(port=5173,interfaces=os.networkInterfaces()){
 const seen=new Set(),results=[];
 for(const [adapter,addresses] of Object.entries(interfaces??{}))for(const address of addresses??[]){
  const family=typeof address.family==='string'?address.family:String(address.family);
  if(family!=='IPv4'&&family!=='4'||address.internal||!address.address||address.address.startsWith('169.254.'))continue;
  const url=`http://${address.address}:${port}`;
  if(!seen.has(url)){seen.add(url);results.push({adapter,url,address:address.address});}
 }
 return results;
}
module.exports={lanUrls};
