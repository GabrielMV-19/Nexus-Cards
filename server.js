const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./authRoutes');
const produtosRoutes = require('./produtosRoutes');
const estoqueRoutes = require('./estoqueRoutes');
const vendasRoutes = require('./vendasRoutes');
const clientesRoutes = require('./clientesRoutes');
const torneiosRoutes = require('./torneiosRoutes');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Rota de Healthcheck
app.get('/api/health', (req, res) => {
  res.json({
    sistema: 'Nexus Manager API',
    empresa: 'Nexus Cards Comércio e Eventos Ltda.',
    status: 'ONLINE',
    timestamp: new Date().toISOString()
  });
});

// Rotas dos módulos (RF01 a RF07)
app.use('/api/auth', authRoutes);
app.use('/api/produtos', produtosRoutes);
app.use('/api/estoque', estoqueRoutes);
app.use('/api/vendas', vendasRoutes);
app.use('/api/clientes', clientesRoutes);
app.use('/api/torneios', torneiosRoutes);

app.listen(PORT, () => {
  console.log(`=========================================================`);
  console.log(` Nexus Manager Backend rodando na porta ${PORT}`);
  console.log(` Stack: Node.js + Express + PostgreSQL (RNF02)`);
  console.log(`=========================================================`);
});
