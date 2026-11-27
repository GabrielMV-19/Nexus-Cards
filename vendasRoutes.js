const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// GET /api/vendas (RF05)
router.get('/', authenticate, authorize('Diretoria', 'Vendas'), async (req, res) => {
  try {
    const result = await db.query(`
      SELECT v.*, c.nome AS cliente_nome, f.nome AS funcionario_nome
      FROM vendas v
      LEFT JOIN clientes c ON c.id = v.cliente_id
      JOIN funcionarios f ON f.id = v.funcionario_id
      ORDER BY v.data_venda DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar vendas.' });
  }
});

// POST /api/vendas (RF05, RD03, RD04, RD10, RD11, RD12, RD13)
router.post('/', authenticate, authorize('Diretoria', 'Vendas'), async (req, res) => {
  const client = await db.pool.connect();
  try {
    const { canal, cliente_id, itens } = req.body;

    if (!['Loja Física', 'Venda Online'].includes(canal)) {
      return res.status(400).json({ erro: 'Regra RD12: Canal inválido. Utilize "Loja Física" ou "Venda Online".' });
    }
    if (!Array.isArray(itens) || itens.length === 0) {
      return res.status(400).json({ erro: 'A venda deve conter ao menos um item (RNF06).' });
    }

    await client.query('BEGIN');

    let valorTotal = 0;
    const itensProcessados = [];

    // Validação de estoque com bloqueio de linha (FOR UPDATE) - RD03 e RD04
    for (const item of itens) {
      const qtd = parseInt(item.quantidade, 10);
      if (!item.produto_id || isNaN(qtd) || qtd <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ erro: 'Quantidade inválida nos itens da venda.' });
      }

      const prodRes = await client.query(
        'SELECT id, nome, preco, estoque FROM produtos WHERE id = $1 FOR UPDATE',
        [item.produto_id]
      );

      if (prodRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ erro: `Produto ID ${item.produto_id} não encontrado.` });
      }

      const prod = prodRes.rows[0];
      if (prod.estoque < qtd) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          erro: `Regra RD04: Estoque insuficiente para "${prod.nome}". Disponível: ${prod.estoque}, solicitado: ${qtd}.`
        });
      }

      const subtotal = Number(prod.preco) * qtd;
      valorTotal += subtotal;
      itensProcessados.push({ produto: prod, quantidade: qtd, subtotal });
    }

    const codigoVenda = `V-${Date.now().toString().slice(-6)}`;

    // RD11 & RD12: Inserir cabeçalho da venda
    const vendaRes = await client.query(
      `INSERT INTO vendas (codigo_venda, cliente_id, funcionario_id, canal, valor_total)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [codigoVenda, cliente_id || null, req.user.id, canal, valorTotal]
    );
    const vendaCriada = vendaRes.rows[0];

    // RD13 & RD10: Gravar itens, baixar estoque e registrar histórico
    for (const ip of itensProcessados) {
      await client.query(
        `INSERT INTO itens_venda (venda_id, produto_id, quantidade, preco_unitario, subtotal)
         VALUES ($1, $2, $3, $4, $5)`,
        [vendaCriada.id, ip.produto.id, ip.quantidade, ip.produto.preco, ip.subtotal]
      );

      await client.query(
        'UPDATE produtos SET estoque = estoque - $1 WHERE id = $2',
        [ip.quantidade, ip.produto.id]
      );

      await client.query(
        `INSERT INTO movimentacoes_estoque (produto_id, funcionario_id, tipo, quantidade, motivo)
         VALUES ($1, $2, 'SAIDA_VENDA', $3, $4)`,
        [ip.produto.id, req.user.id, ip.quantidade, `${canal} #${codigoVenda}`]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      mensagem: 'Venda registrada e estoque atualizado com sucesso.',
      venda: vendaCriada
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ erro: 'Erro ao processar venda: ' + err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
