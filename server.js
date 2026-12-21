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
app.use(express.json({limit:"32kb"}));app.use(express.static(path.join(__dirname,"public")));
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
function snapshot(r){return {id:r.id,host:r.host,mode:r.mode,map:r.map,started:r.started,players:r.players.map(k=>({username:db.users[k]?.username||k,x:r.state[k]?.x??0,z:r.state[k]?.z??0,yaw:r.state[k]?.yaw??0,pitch:r.state[k]?.pitch??0,health:r.state[k]?.health??100,ammo:r.state[k]?.ammo??30,reserve:r.state[k]?.reserve??90,reloading:!!r.state[k]?.reloading,score:r.state[k]?.score??0}))}}
function emitRoom(r){io.to(r.id).emit("room:update",snapshot(r));io.emit("rooms",roomList())}
function removeFromRooms(key,socket){for(const [id,r] of rooms){if(!r.players.includes(key))continue;r.players=r.players.filter(x=>x!==key);delete r.state[key];socket.leave(id);if(!r.players.length)rooms.delete(id);else{if(r.host===key)r.host=r.players[0];emitRoom(r)}}}
io.use((socket,next)=>{const username=sessions.get(socket.handshake.auth?.token);if(!username||!db.users[username])return next(new Error("Unauthorized"));socket.username=username;next()});
io.on("connection",socket=>{
 const key=socket.username,u=db.users[key];online.set(key,{socket:socket.id,username:u.username});io.emit("presence",[...online.values()].map(x=>x.username));socket.emit("rooms",roomList());
 socket.on("room:create",({mode="classic",map="Dust District"}={})=>{removeFromRooms(key,socket);const id=crypto.randomBytes(3).toString("hex").toUpperCase(),r={id,host:key,mode:String(mode).slice(0,20),map:["Dust District","Frostline","Neon Yard"].includes(map)?map:"Dust District",players:[key],started:false,state:{}};rooms.set(id,r);socket.join(id);socket.emit("room:joined",snapshot(r));emitRoom(r)});
 socket.on("room:join",raw=>{const r=rooms.get(String(raw||"").toUpperCase());if(!r||r.started||r.players.length>=10)return socket.emit("notice","Room unavailable, already started, or full");if(!r.players.includes(key)){r.players.push(key);socket.join(r.id)}socket.emit("room:joined",snapshot(r));emitRoom(r)});
 socket.on("room:leave",()=>removeFromRooms(key,socket));
 socket.on("room:invite",({username,roomId}={})=>{const r=rooms.get(String(roomId||"").toUpperCase()),target=online.get(cleanName(username));if(!r||!r.players.includes(key)||!target)return;io.to(target.socket).emit("room:invite",{roomId:r.id,from:u.username})});
 socket.on("match:start",()=>{const r=[...rooms.values()].find(x=>x.players.includes(key));if(!r||r.host!==key)return socket.emit("notice","Only the lobby host can start the match");if(r.players.length<1)return;r.started=true;r.state={};for(const p of r.players)r.state[p]={x:0,y:1.7,z:5,yaw:0,pitch:0,health:100,ammo:30,reserve:90,reloading:false,score:0,lastMove:Date.now(),lastShot:0};io.to(r.id).emit("match:started",snapshot(r));emitRoom(r)});
 socket.on("match:move",data=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||!data)return;const now=Date.now(),dt=clamp((now-p.lastMove)/1000,.01,.15),x=clamp(Number(data.x),-11,11),z=clamp(Number(data.z),-16,9),dx=x-p.x,dz=z-p.z,max=7.5*dt+.45,dist=Math.hypot(dx,dz);if(dist>max){const scale=max/dist;p.x+=dx*scale;p.z+=dz*scale}else{p.x=x;p.z=z}p.yaw=clamp(Number(data.yaw),-100000,100000);p.pitch=clamp(Number(data.pitch),-1.4,1.4);p.lastMove=now});
 socket.on("match:reload",()=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||p.health<=0||p.reloading||p.ammo>=30||p.reserve<=0)return;p.reloading=true;io.to(r.id).emit("match:state",snapshot(r));setTimeout(()=>{if(r.state[key]!==p||!r.started)return;const loaded=Math.min(30-p.ammo,p.reserve);p.ammo+=loaded;p.reserve-=loaded;p.reloading=false;io.to(r.id).emit("match:state",snapshot(r))},1250)});
 socket.on("match:fire",()=>{const r=[...rooms.values()].find(x=>x.players.includes(key)&&x.started),p=r?.state[key];if(!p||p.health<=0||p.reloading)return;const now=Date.now();if(now-p.lastShot<140||p.ammo<=0)return;p.lastShot=now;p.ammo--;const dir={x:-Math.sin(p.yaw)*Math.cos(p.pitch),y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)},origin={x:p.x,y:1.55,z:p.z};let best=null,bestT=55;for(const enemy of r.players){if(enemy===key)continue;const q=r.state[enemy];if(!q||q.health<=0)continue;const vx=q.x-origin.x,vy=1.0-origin.y,vz=q.z-origin.z,t=vx*dir.x+vy*dir.y+vz*dir.z;if(t<0||t>bestT)continue;const d2=(vx-dir.x*t)**2+(vy-dir.y*t)**2+(vz-dir.z*t)**2;if(d2<.65*.65){best=enemy;bestT=t}}if(best){const victim=r.state[best];victim.health=Math.max(0,victim.health-34);if(victim.health===0){p.score++;io.to(r.id).emit("match:elimination",{killer:u.username,victim:db.users[best]?.username||best})}}io.to(r.id).emit("match:shot",{username:u.username,origin,direction:dir,hit:best?db.users[best]?.username:null,health:p.health,ammo:p.ammo});io.to(r.id).emit("match:state",snapshot(r))});
 socket.on("disconnect",()=>{if(online.get(key)?.socket===socket.id)online.delete(key);removeFromRooms(key,socket);io.emit("presence",[...online.values()].map(x=>x.username))});
});
setInterval(()=>{for(const r of rooms.values())if(r.started)io.to(r.id).emit("match:state",snapshot(r))},50).unref();
server.listen(PORT,"0.0.0.0",()=>console.log("TacticalStrike listening on "+PORT));
