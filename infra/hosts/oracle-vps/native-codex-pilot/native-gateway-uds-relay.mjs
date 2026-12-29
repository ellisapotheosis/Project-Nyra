import net from "node:net";
import fs from "node:fs";
const socketPath="/relay/gateway.sock";
if (fs.existsSync(socketPath)) throw new Error("relay socket exists; refuse overwrite");
const server=net.createServer(client=>{
  const target=net.createConnection({host:"127.0.0.1",port:19190});
  const close=()=>{client.destroy();target.destroy()};
  client.on("error",close);target.on("error",close);
  client.on("close",()=>target.destroy());target.on("close",()=>client.destroy());
  client.setTimeout(1800000,close);target.setTimeout(1800000,close);
  client.pipe(target);target.pipe(client);
});
server.maxConnections=32;
server.on("error",()=>process.exit(1));
server.listen(socketPath,()=>fs.chmodSync(socketPath,0o600));
for (const sig of ["SIGINT","SIGTERM"]) process.on(sig,()=>server.close(()=>process.exit(0)));
