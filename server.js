import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import bcrypt from "bcryptjs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express(),server=http.createServer(app);
const io=new Server(server,{cors:{origin:false},pingInterval:20000,pingTimeout:30000});
const PORT=process.env.PORT||3000,DATA=process.env.DATA_DIR||path.join(__dirname,"data");
await fs.mkdir(DATA,{recursive:true});
const dbFile=path.join(DATA,"users.json");
async function load(){try{return JSON.parse(await fs.readFile(dbFile,"utf8"))}catch{return {users:{}}}}
async function save(){const tmp=dbFile+".tmp";await fs.writeFile(tmp,JSON.stringify(db,null,2));await fs.rename(tmp,dbFile)}
let db=await load();
const sessions=new Map(),online=new Map(),rooms=new Map();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
const cleanName=v=>String(v||"").trim().toLowerCase();
app.use(express.json({limit:"32kb"}));app.use("/vendor/three",express.static(path.join(__dirname,"node_modules/three")));app.use(express.static(path.join(__dirname,"public")));
app.get("/healthz",(_,res)=>res.json({ok:true,players:online.size,rooms:rooms.size,uptime:Math.round(process.uptime())}));
function publicUser(u){return {username:u.username,friends:u.friends||[],requests:u.requests||[]}}
function auth(req,res,next){const token=(req.headers.authorization||"").replace(/^Bearer /,"");const username=sessions.get(token);if(!username||!db.users[username])return res.status(401).json({error:"Please sign in again"});req.user=db.users[username];next()}
app.post("/api/register",async(req,res)=>{try{const username=String(req.body.username||"").trim(),password=String(req.body.password||""),key=cleanName(username);if(!/^[a-zA-Z0-9_]{3,16}$/.test(username)||password.length<6)return res.status(400).json({error:"Use a 3–16 character username and password of at least 6 characters."});if(db.users[key])return res.status(409).json({error:"Username already exists"});db.users[key]={username,password:await bcrypt.hash(password,10),friends:[],requests:[]};await save();const token=crypto.randomUUID();sessions.set(token,key);res.json({token,user:publicUser(db.users[key])})}catch(e){console.error("register",e);res.status(500).json({error:"Could not create account"})}});
app.post("/api/login",async(req,res)=>{const key=cleanName(req.body.username),u=db.users[key];if(!u||!await bcrypt.compare(String(req.body.password||""),u.password))return res.status(401).json({error:"Incorrect username or password"});const token=crypto.randomUUID();sessions.set(token,key);res.json({token,user:publicUser(u)})});
app.get("/api/me",auth,(req,res)=>res.json({user:publicUser(req.user),online:[...online.values()].map(x=>x.username)}));
app.post("/api/friends/request",auth,async(req,res)=>{const target=cleanName(req.body.username),u=req.user,t=db.users[target],own=cleanName(u.username);if(!t||target===own)return res.status(404).json({error:"Player not found"});if((u.friends||[]).includes(target))return res.status(409).json({error:"Already friends"});t.requests=t.requests||[];if(!t.requests.includes(own))t.requests.push(own);await save();const s=online.get(target);if(s)io.to(s.socket).emit("friend-request",{username:u.username});res.json({ok:true})});
app.post("/api/friends/accept",auth,async(req,res)=>{const key=cleanName(req.body.username),u=req.user,own=cleanName(u.username);u.requests=u.requests||[];u.friends=u.friends||[];if(!u.requests.includes(key))return res.status(404).json({error:"Request not found"});u.requests=u.requests.filter(x=>x!==key);if(!u.friends.includes(key))u.friends.push(key);if(db.users[key]){db.users[key].friends=db.users[key].friends||[];if(!db.users[key].friends.includes(own))db.users[key].friends.push(own)}await save();res.json({ok:true})});
app.get("/api/friends",auth,(req,res)=>res.json({friends:(req.user.friends||[]).map(k=>({username:db.users[k]?.username||k,online:online.has(k)})),requests:(req.user.requests||[]).map(k=>db.users[k]?.username||k)}));
function roomList(){return [...rooms.values()].map(r=>({id:r.id,mode:r.mode,map:r.map,count:r.players.length,started:r.started}))}
function snapshot(r){return {id:r.id,host:r.host,mode:r.mode,map:r.map,started:r.started,phase:r.phase||"lobby",round:r.round||0,timeLeft:r.roundEndsAt?Math.max(0,Math.ceil((r.roundEndsAt-Date.now())/1000)):0,teamScores:r.teamScores||{alpha:0,bravo:0},roundWins:r.roundWins||{alpha:0,bravo:0},players:r.players.map(k=>({username:db.users[k]?.username||k,team:r.state[k]?.team||"alpha",x:r.state[k]?.x??0,z:r.state[k]?.z??0,yaw:r.state[k]?.yaw??0,pitch:r.state[k]?.pitch??0,health:r.state[k]?.health??100,ammo:r.state[k]?.ammo??30,reserve:r.state[k]?.reserve??90,reloading:!!r.state[k]?.reloading,credits:r.state[k]?.credits??800,weapon:r.state[k]?.weapon||"rifle",armor:r.state[k]?.armor||0,score:r.state[k]?.score??0,respawnAt:r.state[k]?.respawnAt||0}))}}
function emitRoom(r){io.to(r.id).emit("room:update",snapshot(r));io.emit("rooms",roomList())}
function obstaclesForMap(map){
 const a=[{x:-12,z:-7,w:1,d:20,h:4},{x:12,z:-7,w:1,d:20,h:4},{x:0,z:-17,w:24,d:1,h:4},{x:0,z:9,w:24,d:1,h:4}];
 const add=(x,z,w,h,d)=>a.push({x,z,w,d,h});
 if(map==="Dust District"){add(-8,-5,6,4,7);add(8,-9,6,5,8);add(-8,5,5,3.4,5);add(8,4,5,3.4,5);add(0,-14,9,3,2);add(0,0,2,1.8,5);add(-3,-7,2,1.5,2);add(3,5,2,1.3,2);add(-5,1,1.5,1.2,1.5)}
 else if(map==="Frostline"){add(-8,-6,5,5,10);add(8,-6,5,5,10);add(0,-14,7,3.5,3);add(-8,5,4,3.2,5);add(8,5,4,3.2,5);add(0,-3,1.4,2.2,7);add(-3,1,2,1.5,2);add(3,-9,2,1.5,2);add(0,6,2,1.2,1.5)}
 else {add(-8,-7,5,5,9);add(8,-7,5,5,9);add(-8,5,5,4,5);add(8,5,5,4,5);add(0,-14,9,3.5,2);add(0,1,1.5,2.5,7);add(-3,-2,2,1.4,2);add(3,-10,2,1.4,2);add(0,7,2,1.2,1.5)}
 return a;
}
function safeSpawn(map,team,slot=0){
 const preferred=[team==="alpha"?-8:8,7-(slot%3)*1.5];
 const candidates=[preferred,[team==="alpha"?-9:9,0],[team==="alpha"?-5:5,7],[0,7],[team==="alpha"?-9:9,-12],[0,-12],[team==="alpha"?-4:4,-8]];
 for(const [x,z] of candidates){if(!collidesAt(map,x,z,.48))return {x,z}}
 for(let z=8;z>=-15;z-=1)for(let x=-10;x<=10;x+=1)if(!collidesAt(map,x,z,.48))return {x,z};
 return {x:0,z:-12};
}
function collidesAt(map,x,z,radius=.38){
 return obstaclesForMap(map).some(o=>x>o.x-o.w/2-radius&&x<o.x+o.w/2+radius&&z>o.z-o.d/2-radius&&z<o.z+o.d/2+radius);
}
function shotBlocked(map,origin,dir,maxT){
 for(const o of obstaclesForMap(map)){
  let lo=0,hi=maxT;
  const min=[o.x-o.w/2,o.y??0,o.z-o.d/2],max=[o.x+o.w/2,o.h,o.z+o.d/2];
  const org=[origin.x,origin.y,origin.z],dv=[dir.x,dir.y,dir.z];
  for(let i=0;i<3;i++){
   if(Math.abs(dv[i])<1e-8){if(org[i]<min[i]||org[i]>max[i]){lo=Infinity;break}}
   else{let t1=(min[i]-org[i])/dv[i],t2=(max[i]-org[i])/dv[i];if(t1>t2)[t1,t2]=[t2,t1];lo=Math.max(lo,t1);hi=Math.min(hi,t2);if(lo>hi){lo=Infinity;break}}
  }
  if(lo>=0&&lo<maxT&&hi>=lo)return true;
 }
 return false;
}

function removeFromRooms(key,socket){for(const [id,r] of rooms){if(!r.players.includes(key))continue;r.players=r.players.filter(x=>x!==key);delete r.state[key];socket.leave(id);if(!r.players.length)rooms.delete(id);else{if(r.host===key)r.host=r.players[0];emitRoom(r)}}}
io.use((socket,next)=>{const username=sessions.get(socket.handshake.auth?.token);if(!username||!db.users[username])return next(new Error("Unauthorized"));socket.username=username;next()});
io.on("connection",socket=>{
 const key=socket.username,u=db.users[key];online.set(key,{socket:socket.id,username:u.username});io.emit("presence",[...online.values()].map(x=>x.username));socket.emit("rooms",roomList());
 socket.on("room:create",({mode="classic",map="Dust District"}={})=>{removeFromRooms(key,socket);const id=crypto.randomBytes(3).toString("hex").toUpperCase(),r={id,host:key,mode:String(mode).slice(0,20),map:["Dust District","Frostline","Neon Yard"].includes(map)?map:"Dust District",players:[key],started:false,state:{}};rooms.set(id,r);socket.join(id);socket.emit("room:joined",snapshot(r));emitRoom(r)});
 socket.on("room:join",raw=>{const r=rooms.get(String(raw||"").toUpperCase());if(!r||r.started||r.players.length>=10)return socket.emit("notice","Room unavailable, already started, or full");if(!r.players.includes(key)){r.players.push(key);socket.join(r.id)}socket.emit("room:joined",snapshot(r));emitRoom(r)});
 socket.on("room:leave",()=>removeFromRooms(key,socket));
 socket.on("room:invite",({username,roomId}={})=>{const r=rooms.get(String(roomId||"").toUpperCase()),target=online.get(cleanName(username));if(!r||!r.players.includes(key)||!target)return;io.to(target.socket).emit("room:invite",{roomId:r.id,from:u.username})});
 socket.on("match:start",()=>{const r=[...rooms.values()].find(x=>x.players.includes(key));if(!r||r.host!==key)return socket.emit("notice","Only the lobby host can start the match");if(r.players.length<2)return socket.emit("notice","Invite at least one more player for a team match");r.started=true;r.phase="live";r.round=1;r.teamScores={alpha:0,bravo:0};r.roundWins={alpha:0,bravo:0};r.roundEndsAt=Date.now()+180000;r.buyEndsAt=Date.now()+15000;r.state={};r.players.forEach((p,i)=>{const slot=Math.floor(i/2),team=i%2?"bravo":"alpha",spawn=safeSpawn(r.map,team,slot);r.state[p]={x:spawn.x,y:1.7,z:spawn.z,yaw:team==="alpha"?Math.PI:0,pitch:0,health:100,ammo:30,reserve:90,reloading:false,credits:800,weapon:"rifle",armor:0,score:0,team,lastMove:Date.now(),lastShot:0,respawnAt:0}});io.to(r.id).emit("match:started",snapshot(r));emitRoom(r)});
 socket.on("match:move",data=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||!data||p.health<=0)return;const now=Date.now(),dt=clamp((now-p.lastMove)/1000,.01,.15),x=clamp(Number(data.x),-11,11),z=clamp(Number(data.z),-16,9),dx=x-p.x,dz=z-p.z,max=7.5*dt+.45,dist=Math.hypot(dx,dz),scale=dist>max?max/dist:1,nx=p.x+dx*scale,nz=p.z+dz*scale;if(!collidesAt(r.map,nx,p.z))p.x=nx;if(!collidesAt(r.map,p.x,nz))p.z=nz;p.yaw=clamp(Number(data.yaw),-100000,100000);p.pitch=clamp(Number(data.pitch),-1.4,1.4);p.isCrouching=!!data.crouching;p.isJumping=!!data.jumping;p.isMoving=dist>.08;p.lastMove=now});
 socket.on("match:buy",({item}={})=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||p.health<=0||r.phase!=="live"||Date.now()>(r.buyEndsAt||0))return;const c={pistol:[300,20,60],smg:[1200,30,90],rifle:[2700,30,90],sniper:[4750,10,30],shotgun:[2000,8,32],armor:[650],grenade:[300]},v=c[item];if(!v||p.credits<v[0])return socket.emit("notice","NOT ENOUGH CREDITS");p.credits-=v[0];if(item==="armor")p.armor=100;else if(item==="grenade")p.grenades=(p.grenades||0)+1;else{p.weapon=item;p.ammo=v[1];p.reserve=v[2];p.reloading=false}io.to(r.id).emit("match:state",snapshot(r))});
 socket.on("match:reload",()=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||p.health<=0||p.reloading||p.ammo>=30||p.reserve<=0)return;p.reloading=true;io.to(r.id).emit("match:state",snapshot(r));setTimeout(()=>{if(r.state[key]!==p||!r.started)return;const loaded=Math.min(30-p.ammo,p.reserve);p.ammo+=loaded;p.reserve-=loaded;p.reloading=false;io.to(r.id).emit("match:state",snapshot(r))},1250)});
 socket.on("match:fire",()=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||p.health<=0||p.reloading)return;const now=Date.now();const rate={pistol:300,smg:85,rifle:140,sniper:1200,shotgun:750}[p.weapon||"rifle"]||140;if(now-p.lastShot<rate||p.ammo<=0)return;p.lastShot=now;p.ammo--;const spread=p.isCrouching?.0018:p.isJumping?.035:p.isMoving?.022:.008,dir0={x:-Math.sin(p.yaw)*Math.cos(p.pitch),y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)},dir={x:dir0.x+(Math.random()-.5)*spread,y:dir0.y+(Math.random()-.5)*spread,z:dir0.z+(Math.random()-.5)*spread},dl=Math.hypot(dir.x,dir.y,dir.z);dir.x/=dl;dir.y/=dl;dir.z/=dl;const origin={x:p.x,y:p.isCrouching?1.15:1.55,z:p.z};let best=null,bestT=55;for(const enemy of r.players){if(enemy===key)continue;const q=r.state[enemy];if(!q||q.health<=0||q.team===p.team)continue;const vx=q.x-origin.x,vy=1.0-origin.y,vz=q.z-origin.z,t=vx*dir.x+vy*dir.y+vz*dir.z;if(t<0||t>bestT)continue;const d2=(vx-dir.x*t)**2+(vy-dir.y*t)**2+(vz-dir.z*t)**2;if(d2<.65*.65&&!shotBlocked(r.map,origin,dir,t)){best=enemy;bestT=t}}if(best){const victim=r.state[best];const damage=({pistol:20,smg:22,rifle:34,sniper:85,shotgun:14}[p.weapon||"rifle"]||34),absorbed=Math.min(victim.armor||0,damage*.55);victim.armor=Math.max(0,(victim.armor||0)-absorbed);victim.health=Math.max(0,victim.health-(damage-absorbed));if(victim.health===0){p.score++;r.teamScores[p.team]=(r.teamScores[p.team]||0)+1;victim.respawnAt=Date.now()+800;io.to(r.id).emit("match:elimination",{killer:u.username,victim:db.users[best]?.username||best,team:p.team,teamScores:r.teamScores})}}io.to(r.id).emit("match:shot",{username:u.username,origin,direction:dir,hit:best?db.users[best]?.username:null,health:p.health,ammo:p.ammo});io.to(r.id).emit("match:state",snapshot(r))});
 socket.on("disconnect",()=>{if(online.get(key)?.socket===socket.id)online.delete(key);removeFromRooms(key,socket);io.emit("presence",[...online.values()].map(x=>x.username))});
});
setInterval(()=>{for(const r of rooms.values()){if(!r.started)continue;const now=Date.now();if(r.phase==="live"){for(const k of r.players){const p=r.state[k];if(p?.respawnAt&&now>=p.respawnAt){p.health=100;p.ammo=30;p.reserve=90;p.reloading=false;p.respawnAt=0;const i=r.players.indexOf(k),slot=Math.floor(i/2),spawn=safeSpawn(r.map,p.team,slot);p.x=spawn.x;p.z=spawn.z;p.yaw=p.team==="alpha"?Math.PI:0;p.lastMove=now;io.to(r.id).emit("match:respawn",{username:db.users[k]?.username||k,x:p.x,z:p.z,yaw:p.yaw})}}if(r.teamScores.alpha>=10||r.teamScores.bravo>=10||now>=r.roundEndsAt){const winner=r.teamScores.alpha===r.teamScores.bravo?null:(r.teamScores.alpha>r.teamScores.bravo?"alpha":"bravo");if(winner)r.roundWins[winner]++;r.phase="intermission";r.roundEndsAt=now+8000;io.to(r.id).emit("match:round-end",{winner,round:r.round,teamScores:r.teamScores,roundWins:r.roundWins})}}else if(r.phase==="intermission"&&now>=r.roundEndsAt){if(r.roundWins.alpha>=3||r.roundWins.bravo>=3){r.phase="finished";r.started=false;io.to(r.id).emit("match:finished",{winner:r.roundWins.alpha>r.roundWins.bravo?"alpha":"bravo",roundWins:r.roundWins})}else{r.round++;r.phase="live";r.teamScores={alpha:0,bravo:0};r.roundEndsAt=now+180000;r.buyEndsAt=now+15000;for(const k of r.players){const p=r.state[k];if(!p)continue;p.health=100;p.ammo=30;p.reserve=90;p.reloading=false;p.respawnAt=0;const i=r.players.indexOf(k),slot=Math.floor(i/2),spawn=safeSpawn(r.map,p.team,slot);p.x=spawn.x;p.z=spawn.z;p.yaw=p.team==="alpha"?Math.PI:0;p.lastMove=now}}}io.to(r.id).emit("match:state",snapshot(r))}},50).unref();
server.listen(PORT,"0.0.0.0",()=>console.log("TacticalStrike listening on "+PORT));
