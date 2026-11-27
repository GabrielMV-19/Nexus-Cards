const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// GET /api/produtos (RF02 - Consulta)
router.get('/', authenticate, async (req, res) => {
  try {
    const { busca } = req.query;
    let sql = 'SELECT * FROM produtos ORDER BY id DESC';
    let params = [];
    if (busca) {
      sql = 'SELECT * FROM produtos WHERE LOWER(nome) LIKE LOWER($1) OR LOWER(sku) LIKE LOWER($1) ORDER BY id DESC';
      params = [`%${busca}%`];
    }
    const result = await db.query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar produtos.' });
  }
});

// POST /api/produtos (RF02, RD01, RD02, RD03, RNF06)
router.post('/', authenticate, authorize('Diretoria', 'Estoque'), async (req, res) => {
  const client = await db.pool.connect();
  try {
    const { sku, nome, categoria, jogo, colecao, conservacao, preco, estoque, estoque_minimo } = req.body;

    if (!sku || !nome || !categoria || !jogo || preco === undefined) {
      return res.status(400).json({ erro: 'Campos obrigatórios ausentes (RNF06).' });
    }
    if (categoria === 'Carta Avulsa' && (!colecao || !conservacao)) {
      return res.status(400).json({ erro: 'Regra RD02: Cartas avulsas exigem coleção e conservação.' });
    }
    if (Number(preco) <= 0 || Number(estoque || 0) < 0) {
      return res.status(400).json({ erro: 'Regra RD03: Preço deve ser positivo e estoque não pode ser negativo.' });
    }

    await client.query('BEGIN');

    const insertProd = await client.query(
      `INSERT INTO produtos (sku, nome, categoria, jogo, colecao, conservacao, preco, estoque, estoque_minimo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        sku.trim(),
        nome.trim(),
        categoria,
        jogo.trim(),
        categoria === 'Carta Avulsa' ? colecao.trim() : (colecao || null),
        categoria === 'Carta Avulsa' ? conservacao.trim() : null,
        Number(preco),
        Number(estoque || 0),
        Number(estoque_minimo || 1)
      ]
    );

    const novoProduto = insertProd.rows[0];

    // RD10: Registrar histórico de movimentação inicial
    if (novoProduto.estoque > 0) {
      await client.query(
        `INSERT INTO movimentacoes_estoque (produto_id, funcionario_id, tipo, quantidade, motivo)
         VALUES ($1, $2, 'ENTRADA', $3, 'Cadastro inicial de produto')`,
        [novoProduto.id, req.user.id, novoProduto.estoque]
      );
    }

    await client.query('COMMIT');
    res.status(201).json(novoProduto);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'SKU já cadastrado no sistema.' });
    }
    res.status(500).json({ erro: 'Erro ao cadastrar produto: ' + err.message });
  } finally {
    client.release();
  }
});

// PUT /api/produtos/:id (RF02 - Edição)
router.put('/:id', authenticate, authorize('Diretoria', 'Estoque'), async (req, res) => {
  try {
    const { id } = req.params;
    const { nome, categoria, jogo, colecao, conservacao, preco, estoque_minimo } = req.body;

    if (categoria === 'Carta Avulsa' && (!colecao || !conservacao)) {
      return res.status(400).json({ erro: 'Regra RD02: Cartas avulsas exigem coleção e conservação.' });
    }

    const result = await db.query(
      `UPDATE produtos
       SET nome = $1, categoria = $2, jogo = $3, colecao = $4, conservacao = $5, preco = $6, estoque_minimo = $7
       WHERE id = $8 RETURNING *`,
      [
        nome,
        categoria,
        jogo,
        categoria === 'Carta Avulsa' ? colecao : (colecao || null),
        categoria === 'Carta Avulsa' ? conservacao : null,
        Number(preco),
        Number(estoque_minimo || 1),
        id
      ]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ erro: 'Produto não encontrado.' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao atualizar produto.' });
  }
});

module.exports = router;
