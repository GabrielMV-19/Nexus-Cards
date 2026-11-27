const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'nexus_cards_fatec_2026_secret';

// Verifica autenticação (RF01)
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ erro: 'Token de autenticação não fornecido (RF01).' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada.' });
  }
}

// Restringe funcionalidades por perfil (RNF04)
function authorize(...perfisPermitidos) {
  return (req, res, next) => {
    if (!req.user || !perfisPermitidos.includes(req.user.perfil)) {
      return res.status(403).json({
        erro: `Acesso negado (RNF04): perfil '${req.user?.perfil}' não possui permissão para esta operação.`
      });
    }
    next();
  };
}

module.exports = { authenticate, authorize, JWT_SECRET };
