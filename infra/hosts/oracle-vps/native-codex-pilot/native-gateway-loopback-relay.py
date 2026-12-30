import asyncio,pathlib,os,stat
BASE=pathlib.Path(os.environ["NYRA_NATIVE_PILOT_DIR"]).resolve(strict=True)
assert BASE.is_dir() and BASE.stat().st_uid==os.getuid() and stat.S_IMODE(BASE.stat().st_mode)==0o700
SOCKET=BASE/"gateway-relay/gateway.sock"
ACTIVE=0
async def handle(reader,writer):
 global ACTIVE
 if ACTIVE>=32:
  writer.close(); await writer.wait_closed(); return
 ACTIVE+=1
 try:
  info=SOCKET.lstat()
  if not stat.S_ISSOCK(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o600: return
  remote_r,remote_w=await asyncio.wait_for(asyncio.open_unix_connection(str(SOCKET)),3)
  async def pump(src,dst):
   try:
    while data:=await asyncio.wait_for(src.read(65536),1800):
     dst.write(data); await asyncio.wait_for(dst.drain(),20)
   except (OSError,TimeoutError): pass
  a=asyncio.create_task(pump(reader,remote_w)); b=asyncio.create_task(pump(remote_r,writer))
  done,pending=await asyncio.wait((a,b),return_when=asyncio.FIRST_COMPLETED)
  for task in pending: task.cancel()
  await asyncio.gather(*pending,return_exceptions=True)
  remote_w.close(); await remote_w.wait_closed()
 except (OSError,TimeoutError): pass
 finally:
  ACTIVE-=1
  writer.close()
  try: await writer.wait_closed()
  except OSError: pass
async def main():
 server=await asyncio.start_server(handle,"127.0.0.1",19190,backlog=32)
 async with server: await server.serve_forever()
if __name__=="__main__": asyncio.run(main())
