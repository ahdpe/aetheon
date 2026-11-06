export function supportsCompressedStream() {
  try { new DecompressionStream('deflate'); return true; } catch { return false; }
}

export async function decodeStreamMessage(data) {
  if (typeof data === 'string') return JSON.parse(data);
  if (!(data instanceof ArrayBuffer)) throw new Error('Unsupported stream frame');
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks=[]; let length=0;
  try {
    for (;;) {
      const {value,done}=await reader.read(); if(done)break;
      length+=value.byteLength;
      if(length>8*1024*1024)throw new Error('Stream frame too large');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  const bytes=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Decompression is asynchronous; preserve socket order and discard old sessions.
export function createStreamReader(onMessage,onError,{decode=decodeStreamMessage,maxPending=16}={}) {
  let queue=Promise.resolve(),pending=0,active=true;
  return {
    close(){active=false;},
    push(data){
      if(!active)return Promise.resolve();
      if(++pending>maxPending){active=false;onError(new Error('Stream decoder fell behind'));return Promise.resolve();}
      queue=queue.then(async()=>{
        if(!active)return;
        const message=await decode(data);if(active)onMessage(message);
      }).catch(error=>{if(active){active=false;onError(error);}}).finally(()=>pending--);
      return queue;
    }
  };
}
