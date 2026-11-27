const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// GET /api/estoque/movimentacoes (RF04, RD10)
router.get('/movimentacoes', authenticate, authorize('Diretoria', 'Estoque'), async (req, res) => {
  try {
    const result = await db.query(`
      SELECT m.id, m.tipo, m.quantidade, m.motivo, m.data_movimentacao,
             p.sku, p.nome AS produto_nome, f.nome AS funcionario_nome
      FROM movimentacoes_estoque m
      JOIN produtos p ON p.id = m.produto_id
      JOIN funcionarios f ON f.id = m.funcionario_id
      ORDER BY m.data_movimentacao DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao consultar movimentações de estoque.' });
  }
});

// POST /api/estoque/entradas (RF04, RD03, RD10)
router.post('/entradas', authenticate, authorize('Diretoria', 'Estoque'), async (req, res) => {
  const client = await db.pool.connect();
  try {
    const { produto_id, quantidade, motivo } = req.body;
    const qtd = parseInt(quantidade, 10);

    if (!produto_id || isNaN(qtd) || qtd <= 0) {
      return res.status(400).json({ erro: 'Informe produto_id e quantidade maior que zero (RNF06).' });
    }

    await client.query('BEGIN');

    const upd = await client.query(
      'UPDATE produtos SET estoque = estoque + $1 WHERE id = $2 RETURNING *',
      [qtd, produto_id]
    );

    if (upd.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erro: 'Produto não encontrado.' });
    }

    await client.query(
      `INSERT INTO movimentacoes_estoque (produto_id, funcionario_id, tipo, quantidade, motivo)
       VALUES ($1, $2, 'ENTRADA', $3, $4)`,
      [produto_id, req.user.id, qtd, motivo || 'Entrada manual de estoque']
    );

    await client.query('COMMIT');
    res.status(201).json({
      mensagem: 'Entrada de estoque registrada com sucesso.',
      produto: upd.rows[0]
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ erro: 'Erro ao registrar entrada de estoque.' });
  } finally {
    client.release();
  }
});

module.exports = router;
