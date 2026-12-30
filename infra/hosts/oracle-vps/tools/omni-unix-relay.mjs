import net from 'node:net';
const path=process.env.NYRA_RELAY_SOCKET;
if(path!=='/run/nyra-relay/aihorde.sock')process.exit(1);
net.createServer(client=>{
  const upstream=net.connect({path});
  client.on('error',()=>upstream.destroy());upstream.on('error',()=>client.destroy());
  client.pipe(upstream);upstream.pipe(client);
}).listen(3128,'127.0.0.1');
