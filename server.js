const { createServer } = require('./src/app');

const port = Number(process.env.PORT || 3030);
const { server } = createServer();

server.listen(port, () => {
  console.log(`SIAC Pro rodando em http://localhost:${port}`);
});
