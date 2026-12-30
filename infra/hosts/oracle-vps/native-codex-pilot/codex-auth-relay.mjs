import net from "node:net";
const server=net.createServer(c=>{
 const u=net.createConnection({path:"/proxy/auth.sock"});
 const end=()=>{c.destroy();u.destroy()};
 c.on("error",end);u.on("error",end);c.on("close",()=>u.destroy());u.on("close",()=>c.destroy());
 c.pipe(u);u.pipe(c);
});
server.maxConnections=8;
server.listen(18080,"127.0.0.1");
