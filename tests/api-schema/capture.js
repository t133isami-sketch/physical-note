// 疑似Googleに届いた通信をすべて CAP のファイルへ書く。node -r ./tests/api-schema/capture.js tests/e2e/run.js
const fs=require('fs');const {FakeGoogle}=require('../e2e/fake-google.js');const h=FakeGoogle.prototype.handle;
FakeGoogle.prototype.handle=function(m,u,b){fs.appendFileSync(process.env.CAP,JSON.stringify({m,u,b})+'\n');return h.call(this,m,u,b);};
