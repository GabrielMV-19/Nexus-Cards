const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// RNF08 (LGPD): Mascaramento de CPF na listagem padrão
function mascararCPF(cpf) {
  if (!cpf || cpf.length < 11) return '***.***.***-**';
  return `***.${cpf.slice(4, 7)}.${cpf.slice(8, 11)}-**`;
}

// GET /api/clientes (RF03, RNF08)
router.get('/', authenticate, authorize('Diretoria', 'Vendas', 'Eventos'), async (req, res) => {
  try {
    const revelarCpf = req.query.revelar === 'true' && req.user.perfil === 'Diretoria';
    const result = await db.query('SELECT * FROM clientes ORDER BY id DESC');
    const dados = result.rows.map(c => ({
      ...c,
      cpf: revelarCpf ? c.cpf : mascararCPF(c.cpf)
    }));
    res.json(dados);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar clientes.' });
  }
});

// POST /api/clientes (RF03, RNF06, RNF08)
router.post('/', authenticate, authorize('Diretoria', 'Vendas', 'Eventos'), async (req, res) => {
  try {
    const { nome, cpf, telefone, email, jogo_favorito } = req.body;
    if (!nome || !cpf) {
      return res.status(400).json({ erro: 'Nome e CPF são obrigatórios (RNF06).' });
    }

    const result = await db.query(
      `INSERT INTO clientes (nome, cpf, telefone, email, jogo_favorito)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [nome.trim(), cpf.trim(), telefone || null, email || null, jogo_favorito || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'CPF já cadastrado na base de clientes.' });
    }
    res.status(500).json({ erro: 'Erro ao cadastrar cliente.' });
  }
});

module.exports = router;
