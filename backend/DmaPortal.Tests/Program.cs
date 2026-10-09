using DmaPortal.Api;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.Http;
using System.Text.Json.Nodes;
void Check(bool value,string message){if(!value)throw new Exception(message);}
void Reject(Action action){try{action();}catch(ApiException e) when(e.Status==400){return;}throw new Exception("Expected rejection.");}
var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:DemoSecret"]=new string('a',64)}).Build();
var tokens=new DemoTokens(config);var token=tokens.Issue("u-admin");Check(tokens.Verify(token)?.Id=="u-admin","valid token");
Check(tokens.Verify(token+"0")==null,"tampered signature");Check(tokens.Verify("bad")==null,"malformed token");Check(tokens.Verify(tokens.Issue("unknown"))==null,"unknown identity");
var other=new DemoTokens(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:DemoSecret"]=new string('b',64)}).Build());
Check(other.Verify(token)==null,"different signing key");
Check(OrdersService.SortSql("price","asc")=="[price] ASC, o.OrderID DESC","sort direction and tie breaker");
Check(OrdersService.SortSql("price; DROP TABLE Orders","asc")=="[orderId] ASC, o.OrderID DESC","injected column rejected");
Check(OrdersService.SortSql("security","DESC; DROP TABLE Orders")=="[bloombergCode] DESC, o.OrderID DESC","injected direction rejected");
Reject(()=>OrdersService.Range(new QueryCollection(new Dictionary<string,Microsoft.Extensions.Primitives.StringValues>{["fromUtc"]="2026-10-01",["toUtc"]="2026-10-09"})));
var defaults=Responses.SettingsDefaults();var valid=SettingsStore.Merge(defaults,JsonNode.Parse("{\"savedViews\":[{\"path\":\"/orders\"}]}")!.AsObject());Check(valid["savedViews"]!.AsArray().Count==1,"internal saved view");
Reject(()=>SettingsStore.Merge(Responses.SettingsDefaults(),JsonNode.Parse("{\"savedViews\":[{\"path\":\"//evil.test\"}]}")!.AsObject()));
Reject(()=>SettingsStore.Merge(Responses.SettingsDefaults(),JsonNode.Parse("{\"savedViews\":[{\"path\":\"/\\\\evil.test\"}]}")!.AsObject()));
Reject(()=>SettingsStore.Merge(Responses.SettingsDefaults(),new JsonObject{["role"]="admin"}));
Console.WriteLine("Passed: authentication tampering, signing-key separation, SQL sort injection guards, UTC range limit, saved-link validation and privilege-field rejection.");

Check(OrdersService.Markets[9]=="NASDAQ" && OrdersService.Markets[10]=="OMAN","market ID mappings");
Reject(()=>MarketReadiness.Validate(9,new("fake","pass","pass","pass","","0")));
Reject(()=>MarketReadiness.Validate(10,new("open","fake","pass","pass","","0")));
Reject(()=>MarketReadiness.Validate(999,new("open","pass","pass","pass","","0")));
Console.WriteLine("Passed: Nasdaq/Oman mappings and readiness input guards.");

foreach(var id in MarketSchedules.MarketIds) MarketSchedules.Validate(id,MarketSchedules.Default(id));
var schedule=MarketSchedules.Default(1);
Reject(()=>MarketSchedules.Validate(1,schedule with {Phases=[new("open","10:00:00","12:00:00","",false),new("tal","11:00:00","13:00:00","",false)]}));
Reject(()=>MarketSchedules.Validate(1,schedule with {Exceptions=[new("2026-10-10","2026-10-12",true,"Holiday",[]),new("2026-10-12","2026-10-13",true,"Overlap",[])]}));
Reject(()=>MarketSchedules.Validate(1,schedule with {Exceptions=[new("2026-02-30","2026-03-01",true,"Invalid date",[])]}));
var editorConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["MarketSchedules:EditorSubjects:0"]="u-brokerage-support"}).Build();
var service=new MarketSchedules(new SqlDatabase(editorConfig),editorConfig);
Check(service.CanEdit(PortalUser.DemoUsers.First(u=>u.Role=="admin")),"Admin schedule editor");
Check(service.CanEdit(PortalUser.DemoUsers.First(u=>u.Role=="brokerage_support")),"Explicit named schedule editor");
Check(!new MarketSchedules(new SqlDatabase(config),config).CanEdit(PortalUser.DemoUsers.First(u=>u.Role=="brokerage_support")),"Brokerage read only by default");
Console.WriteLine("Passed: all published schedule defaults and interval/date validation.");
