-- ============================================================================
-- NEXUS MANAGER - SCRIPT DE BANCO DE DADOS POSTGRESQL
-- Empresa: Nexus Cards Comércio e Eventos Ltda.
-- Requisitos atendidos: RF01 a RF07 | RNF02, RNF04, RNF06, RNF08 | RD01 a RD13
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Limpeza segura para recriação em ambiente de testes
DROP TABLE IF EXISTS inscricoes_torneio CASCADE;
DROP TABLE IF EXISTS torneios CASCADE;
DROP TABLE IF EXISTS itens_venda CASCADE;
DROP TABLE IF EXISTS vendas CASCADE;
DROP TABLE IF EXISTS movimentacoes_estoque CASCADE;
DROP TABLE IF EXISTS produtos CASCADE;
DROP TABLE IF EXISTS clientes CASCADE;
DROP TABLE IF EXISTS funcionarios CASCADE;

-- 1. FUNCIONÁRIOS E PERFIS DE ACESSO (RF01, RNF04)
CREATE TABLE funcionarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(120) UNIQUE NOT NULL,
    senha_hash VARCHAR(255) NOT NULL,
    perfil VARCHAR(30) NOT NULL CHECK (perfil IN ('Diretoria', 'Vendas', 'Estoque', 'Eventos')),
    cargo VARCHAR(80) NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. PRODUTOS TCG (RF02, RD01, RD02, RD03)
CREATE TABLE produtos (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(30) UNIQUE NOT NULL,
    nome VARCHAR(150) NOT NULL,
    categoria VARCHAR(30) NOT NULL CHECK (categoria IN ('Carta Avulsa', 'Booster', 'Deck', 'Acessório')),
    jogo VARCHAR(80) NOT NULL,
    colecao VARCHAR(100),
    conservacao VARCHAR(40),
    preco NUMERIC(10, 2) NOT NULL CHECK (preco > 0),
    estoque INTEGER NOT NULL DEFAULT 0 CHECK (estoque >= 0), -- RD03: Estoque nunca negativo
    estoque_minimo INTEGER NOT NULL DEFAULT 1 CHECK (estoque_minimo >= 0),
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- RD02: Cartas avulsas exigem coleção e estado de conservação
    CONSTRAINT chk_carta_avulsa_detalhes CHECK (
        categoria <> 'Carta Avulsa' OR (
            colecao IS NOT NULL AND TRIM(colecao) <> '' AND
            conservacao IS NOT NULL AND TRIM(conservacao) <> ''
        )
    )
);

-- 3. CLIENTES (RF03, RNF08 LGPD)
CREATE TABLE clientes (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    cpf VARCHAR(14) UNIQUE NOT NULL,
    telefone VARCHAR(25),
    email VARCHAR(120),
    jogo_favorito VARCHAR(80),
    consentimento_lgpd BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. HISTÓRICO DE MOVIMENTAÇÕES DE ESTOQUE (RF04, RD10)
CREATE TABLE movimentacoes_estoque (
    id SERIAL PRIMARY KEY,
    produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE RESTRICT,
    funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id) ON DELETE RESTRICT,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA_VENDA', 'AJUSTE')),
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    motivo VARCHAR(200) NOT NULL,
    data_movimentacao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. VENDAS FÍSICAS E ONLINE (RF05, RD04, RD11, RD12, RD13)
CREATE TABLE vendas (
    id SERIAL PRIMARY KEY,
    codigo_venda VARCHAR(20) UNIQUE NOT NULL,
    cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
    funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id) ON DELETE RESTRICT, -- RD11
    canal VARCHAR(20) NOT NULL CHECK (canal IN ('Loja Física', 'Venda Online')), -- RD12
    valor_total NUMERIC(10, 2) NOT NULL CHECK (valor_total >= 0),
    data_venda TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP -- RD11
);

CREATE TABLE itens_venda (
    id SERIAL PRIMARY KEY,
    venda_id INTEGER NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
    produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE RESTRICT,
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    preco_unitario NUMERIC(10, 2) NOT NULL CHECK (preco_unitario > 0),
    subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal > 0)
);

-- 6. TORNEIOS E INSCRIÇÕES (RF06, RF07, RD05 a RD09)
CREATE TABLE torneios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    jogo VARCHAR(80) NOT NULL, -- RD05: Vinculado a um jogo
    data_evento VARCHAR(60) NOT NULL,
    taxa_inscricao NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (taxa_inscricao >= 0),
    vagas_max INTEGER NOT NULL CHECK (vagas_max >= 2), -- RD07: Capacidade máxima
    status VARCHAR(20) NOT NULL DEFAULT 'ABERTO' CHECK (status IN ('ABERTO', 'ENCERRADO')), -- RD08
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE inscricoes_torneio (
    id SERIAL PRIMARY KEY,
    torneio_id INTEGER NOT NULL REFERENCES torneios(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'ATIVA' CHECK (status IN ('ATIVA', 'CANCELADA')),
    data_inscricao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RD06: Cliente não pode ter duas inscrições ATIVAS no mesmo torneio
CREATE UNIQUE INDEX idx_unica_inscricao_ativa
ON inscricoes_torneio (torneio_id, cliente_id)
WHERE status = 'ATIVA';

-- ============================================================================
-- CARGA INICIAL DE DADOS (SEED) PARA DEMONSTRAÇÃO
-- ============================================================================

INSERT INTO funcionarios (nome, email, senha_hash, perfil, cargo) VALUES
('Amanda Pires Cardoso', 'diretoria@nexuscards.com.br', '123', 'Diretoria', 'Diretora Executiva'),
('Gabriel Morais Veras', 'vendas@nexuscards.com.br', '123', 'Vendas', 'Atendimento & PDV'),
('Daniel Sae Yoon Kim', 'estoque@nexuscards.com.br', '123', 'Estoque', 'Estoque & Logística'),
('Leo', 'eventos@nexuscards.com.br', '123', 'Eventos', 'Marketing & Torneios');

INSERT INTO produtos (sku, nome, categoria, jogo, colecao, conservacao, preco, estoque, estoque_minimo) VALUES
('NXS-1001', 'Sheoldred, the Apocalypse', 'Carta Avulsa', 'Magic: The Gathering', 'Dominaria United (DMU)', 'NM - Near Mint', 420.00, 3, 1),
('NXS-1002', 'The One Ring', 'Carta Avulsa', 'Magic: The Gathering', 'Tales of Middle-earth (LTR)', 'NM - Near Mint', 510.00, 2, 1),
('NXS-1003', 'Charizard ex (SIR)', 'Carta Avulsa', 'Pokémon TCG', 'Obsidian Flames (OBF)', 'NM - Near Mint', 340.00, 1, 1),
('NXS-1004', 'Blue-Eyes White Dragon', 'Carta Avulsa', 'Yu-Gi-Oh!', 'Legend of Blue Eyes (LOB)', 'SP - Slightly Played', 185.00, 2, 1),
('NXS-2001', 'Booster Box Modern Horizons 3', 'Booster', 'Magic: The Gathering', 'Modern Horizons 3', NULL, 1490.00, 5, 2),
('NXS-2002', 'Booster Escarlate e Violeta 151', 'Booster', 'Pokémon TCG', '151', NULL, 28.00, 24, 10),
('NXS-3001', 'Deck Estrutural Commander Eldrazi', 'Deck', 'Magic: The Gathering', 'Modern Horizons 3', NULL, 380.00, 4, 2),
('NXS-4001', 'Dragon Shield Matte Black (100un)', 'Acessório', 'Universal TCG', NULL, NULL, 79.90, 15, 5);

INSERT INTO clientes (nome, cpf, telefone, email, jogo_favorito) VALUES
('Lucas Ferreira Mendes', '412.889.320-11', '(11) 98765-4321', 'lucas.mendes@email.com', 'Magic: The Gathering'),
('Mariana Costa Oliveira', '389.112.654-09', '(11) 97654-3210', 'mari.costa@email.com', 'Pokémon TCG'),
('Rafael Santos Rocha', '455.201.987-44', '(11) 96543-2109', 'rafael.rocha@email.com', 'Yu-Gi-Oh!'),
('Beatriz Almeida Lima', '398.774.120-88', '(11) 95432-1098', 'bia.lima@email.com', 'Magic: The Gathering');

INSERT INTO torneios (nome, jogo, data_evento, taxa_inscricao, vagas_max, status) VALUES
('Friday Night Magic — Modern', 'Magic: The Gathering', '27/11/2026 às 19:30', 35.00, 4, 'ABERTO'),
('Liga Pokémon Semanal — Standard', 'Pokémon TCG', '28/11/2026 às 14:00', 25.00, 16, 'ABERTO'),
('Torneio OTS Yu-Gi-Oh! Avançado', 'Yu-Gi-Oh!', '29/11/2026 às 15:00', 30.00, 12, 'ABERTO');

INSERT INTO inscricoes_torneio (torneio_id, cliente_id, status) VALUES
(1, 1, 'ATIVA'),
(1, 4, 'ATIVA'),
(2, 2, 'ATIVA'),
(3, 3, 'ATIVA');
