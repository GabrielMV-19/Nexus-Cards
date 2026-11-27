const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// GET /api/torneios (RF06)
router.get('/', authenticate, authorize('Diretoria', 'Eventos'), async (req, res) => {
  try {
    const torneiosRes = await db.query('SELECT * FROM torneios ORDER BY id DESC');
    const inscRes = await db.query(`
      SELECT i.id AS inscricao_id, i.torneio_id, i.cliente_id, c.nome AS cliente_nome
      FROM inscricoes_torneio i
      JOIN clientes c ON c.id = i.cliente_id
      WHERE i.status = 'ATIVA'
    `);

    const lista = torneiosRes.rows.map(t => {
      const inscritos = inscRes.rows.filter(i => i.torneio_id === t.id);
      return {
        ...t,
        vagas_ocupadas: inscritos.length,
        inscritos
      };
    });

    res.json(lista);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar torneios.' });
  }
});

// POST /api/torneios (RF06, RD05, RD07)
router.post('/', authenticate, authorize('Diretoria', 'Eventos'), async (req, res) => {
  try {
    const { nome, jogo, data_evento, taxa_inscricao, vagas_max } = req.body;
    if (!nome || !jogo || !data_evento || !vagas_max) {
      return res.status(400).json({ erro: 'Informe nome, jogo (RD05), data e limite de vagas (RNF06).' });
    }

    const result = await db.query(
      `INSERT INTO torneios (nome, jogo, data_evento, taxa_inscricao, vagas_max)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [nome.trim(), jogo.trim(), data_evento.trim(), Number(taxa_inscricao || 0), parseInt(vagas_max, 10)]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao cadastrar torneio.' });
  }
});

// POST /api/torneios/:id/inscricoes (RF07, RD06, RD07, RD08)
router.post('/:id/inscricoes', authenticate, authorize('Diretoria', 'Eventos'), async (req, res) => {
  const client = await db.pool.connect();
  try {
    const torneioId = req.params.id;
    const { cliente_id } = req.body;

    if (!cliente_id) {
      return res.status(400).json({ erro: 'Informe o cliente_id para inscrição.' });
    }

    await client.query('BEGIN');

    const tRes = await client.query('SELECT * FROM torneios WHERE id = $1 FOR UPDATE', [torneioId]);
    if (tRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erro: 'Torneio não encontrado.' });
    }
    const torneio = tRes.rows[0];

    // RD08: Torneio precisa estar aberto
    if (torneio.status !== 'ABERTO') {
      await client.query('ROLLBACK');
      return res.status(400).json({ erro: 'Regra RD08: Inscrições permitidas apenas em torneios abertos.' });
    }

    // RD06: Verificar inscrição ativa duplicada
    const dupRes = await client.query(
      "SELECT id FROM inscricoes_torneio WHERE torneio_id = $1 AND cliente_id = $2 AND status = 'ATIVA'",
      [torneioId, cliente_id]
    );
    if (dupRes.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ erro: 'Regra RD06: Cliente já possui inscrição ativa neste torneio.' });
    }

    // RD07: Respeitar capacidade máxima
    const countRes = await client.query(
      "SELECT COUNT(*)::int AS total FROM inscricoes_torneio WHERE torneio_id = $1 AND status = 'ATIVA'",
      [torneioId]
    );
    if (countRes.rows[0].total >= torneio.vagas_max) {
      await client.query('ROLLBACK');
      return res.status(400).json({ erro: 'Regra RD07: Capacidade máxima de vagas atingida.' });
    }

    const insRes = await client.query(
      "INSERT INTO inscricoes_torneio (torneio_id, cliente_id, status) VALUES ($1, $2, 'ATIVA') RETURNING *",
      [torneioId, cliente_id]
    );

    await client.query('COMMIT');
    res.status(201).json({
      mensagem: 'Inscrição confirmada com sucesso.',
      inscricao: insRes.rows[0]
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ erro: 'Erro ao realizar inscrição.' });
  } finally {
    client.release();
  }
});

// DELETE /api/torneios/:id/inscricoes/:clienteId (RF07, RD09)
router.delete('/:id/inscricoes/:clienteId', authenticate, authorize('Diretoria', 'Eventos'), async (req, res) => {
  try {
    const { id, clienteId } = req.params;
    const upd = await db.query(
      "UPDATE inscricoes_torneio SET status = 'CANCELADA' WHERE torneio_id = $1 AND cliente_id = $2 AND status = 'ATIVA' RETURNING *",
      [id, clienteId]
    );

    if (upd.rowCount === 0) {
      return res.status(404).json({ erro: 'Inscrição ativa não encontrada.' });
    }

    // RD09: Cancelar inscrição libera a vaga imediatamente na contagem de ATIVAS
    res.json({ mensagem: 'Regra RD09: Inscrição cancelada e vaga liberada com sucesso.' });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao cancelar inscrição.' });
  }
});

module.exports = router;
