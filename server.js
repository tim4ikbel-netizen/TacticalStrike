import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import bcrypt from "bcryptjs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express(), server=http.createServer(app), io=new Server(server);
const PORT=process.env.PORT||3000, DATA=path.join(__dirname,"data");
await fs.mkdir(DATA,{recursive:true});
const dbFile=path.join(DATA,"users.json");
async function load(){try{return JSON.parse(await fs.readFile(dbFile,"utf8"))}catch{return {users:{}}}}
async function save(db){await fs.writeFile(dbFile,JSON.stringify(db,null,2))}
let db=await load();
const sessions=new Map(), online=new Map(), rooms=new Map();
app.use(express.json({limit:"32kb"})); app.use(express.static(path.join(__dirname,"public")));
app.get("/healthz",(_,res)=>res.json({ok:true,players:online.size,rooms:rooms.size}));
function publicUser(u){return {username:u.username,friends:u.friends||[],requests:u.requests||[]}}
function auth(req,res,next){const token=(req.headers.authorization||"").replace(/^Bearer /,"");const username=sessions.get(token);if(!username||!db.users[username])return res.status(401).json({error:"Please sign in again"});req.user=db.users[username];next()}
app.post("/api/register",async(req,res)=>{const username=String(req.body.username||"").trim();const password=String(req.body.password||"");if(!/^[a-zA-Z0-9_]{3,16}$/.test(username)||password.length<6)return res.status(400).json({error:"Use a 3–16 character username and password of at least 6 characters."});if(db.users[username.toLowerCase()])return res.status(409).json({error:"Username already exists"});const key=username.toLowerCase();db.users[key]={username,password:await bcrypt.hash(password,10),friends:[],requests:[]};await save(db);const token=crypto.randomUUID();sessions.set(token,key);res.json({token,user:publicUser(db.users[key])})});
app.post("/api/login",async(req,res)=>{const key=String(req.body.username||"").toLowerCase();const u=db.users[key];if(!u||!await bcrypt.compare(String(req.body.password||""),u.password))return res.status(401).json({error:"Incorrect username or password"});const token=crypto.randomUUID();sessions.set(token,key);res.json({token,user:publicUser(u)})});
app.get("/api/me",auth,(req,res)=>res.json({user:publicUser(req.user),online:[...online.values()].map(x=>x.username)}));
app.post("/api/friends/request",auth,async(req,res)=>{const target=String(req.body.username||"").toLowerCase(),u=req.user,t=db.users[target];if(!t||t===u)return res.status(404).json({error:"Player not found"});if(u.friends.includes(target))return res.status(409).json({error:"Already friends"});t.requests=t.requests||[];if(!t.requests.includes(u.username.toLowerCase()))t.requests.push(u.username.toLowerCase());await save(db);const s=online.get(target);if(s)io.to(s.socket).emit("friend-request",{username:u.username});res.json({ok:true})});
app.post("/api/friends/accept",auth,async(req,res)=>{const key=String(req.body.username||"").toLowerCase(),u=req.user;if(!(u.requests||[]).includes(key))return res.status(404).json({error:"Request not found"});u.requests=u.requests.filter(x=>x!==key);u.friends.push(key);db.users[key]?.friends.push(u.username.toLowerCase());await save(db);res.json({ok:true})});
app.get("/api/friends",auth,(req,res)=>res.json({friends:(req.user.friends||[]).map(k=>({username:db.users[k]?.username||k,online:online.has(k)})),requests:(req.user.requests||[]).map(k=>db.users[k]?.username||k)}));
io.use((socket,next)=>{const token=socket.handshake.auth?.token,username=sessions.get(token);if(!username)return next(new Error("Unauthorized"));socket.username=username;next()});
io.on("connection",socket=>{const key=socket.username,u=db.users[key];online.set(key,{socket:socket.id,username:u.username});io.emit("presence",[...online.values()].map(x=>x.username));
socket.on("room:create",({mode="classic",map="Dust District"}={})=>{const id=crypto.randomBytes(3).toString("hex").toUpperCase();rooms.set(id,{id,host:key,mode,map,players:[key]});socket.join(id);socket.emit("room:joined",rooms.get(id));io.emit("rooms",roomList())});
socket.on("room:join",id=>{const room=rooms.get(String(id).toUpperCase());if(!room||room.players.length>=10)return socket.emit("notice","Room unavailable or full");room.players.push(key);socket.join(room.id);socket.emit("room:joined",room);io.to(room.id).emit("room:update",room);io.emit("rooms",roomList())});
socket.on("room:leave",()=>leaveRoom(key,socket));
socket.on("room:invite",({username,roomId})=>{const target=online.get(String(username).toLowerCase());if(target)io.to(target.socket).emit("room:invite",{roomId,from:u.username})});
socket.on("match:move",data=>{const room=[...rooms.values()].find(r=>r.players.includes(key));if(room)socket.to(room.id).emit("match:state",{username:u.username,...data})});
socket.on("match:shot",data=>{const room=[...rooms.values()].find(r=>r.players.includes(key));if(room)socket.to(room.id).emit("match:shot",{username:u.username,...data})});
socket.on("disconnect",()=>{online.delete(key);leaveRoom(key,socket);io.emit("presence",[...online.values()].map(x=>x.username))});
});
function leaveRoom(key,socket){for(const [id,r] of rooms){if(r.players.includes(key)){r.players=r.players.filter(x=>x!==key);socket.leave(id);if(!r.players.length)rooms.delete(id);else{if(r.host===key)r.host=r.players[0];io.to(id).emit("room:update",r)}}}io.emit("rooms",roomList())}
function roomList(){return [...rooms.values()].map(r=>({id:r.id,mode:r.mode,map:r.map,count:r.players.length}))}
io.on("connection",s=>{s.emit("rooms",roomList())});
server.listen(PORT,"0.0.0.0",()=>console.log("TacticalStrike listening on "+PORT));
