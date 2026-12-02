import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import db from './database.js'

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDistPath = path.resolve(__dirname, '../dist');
const ADMIN_SESSION_TTL = 8 * 60 * 60 * 1000;
const adminSessions = new Map();
const SESSION_SECRET = process.env.SESSION_SECRET;

if (process.env.NODE_ENV !== 'production') {
  app.use(
    cors({
      origin: [
        "http://localhost:5173",
        "http://localhost:5174",
      ],
      credentials: true,
    })
  );
}

app.use(express.json());

const readCookie = (req, name) => {
  const cookies = req.headers.cookie?.split(';') || []
  const cookie = cookies.find((item) => item.trim().startsWith(`${name}=`))

  return cookie ? decodeURIComponent(cookie.trim().slice(name.length + 1)) : ''
}

const credentialsMatch = (provided, expected) => {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false

  const providedBuffer = Buffer.from(provided)
  const expectedBuffer = Buffer.from(expected)

  return (
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  )
}

const createSessionToken = () => {
  const nonce = crypto.randomBytes(32).toString('hex')
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(nonce)
    .digest('hex')

  return `${nonce}.${signature}`
}

const isValidSessionToken = (token) => {
  const [nonce, signature] = token.split('.')

  if (!nonce || !signature || signature.length !== 64) return false

  const expectedSignature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(nonce)
    .digest('hex')

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  )
}

const getAdminSession = (req) => {
  const token = readCookie(req, 'admin_session')
  if (!SESSION_SECRET || !token || !isValidSessionToken(token)) return null

  const session = adminSessions.get(token)

  if (!session) return null

  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token)
    return null
  }

  return { token, session }
}

const requireAdmin = (req, res, next) => {
  if (!getAdminSession(req)) {
    return res.status(401).json({ error: 'Autenticação administrativa necessária.' })
  }

  next()
}

const setAdminSessionCookie = (res, token) => {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `admin_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${ADMIN_SESSION_TTL / 1000}${secure}`
  )
}

app.post('/api/admin/login', async (req, res) => {
  const configuredUsername = process.env.ADMIN_USERNAME
  const configuredPasswordHash = process.env.ADMIN_PASSWORD_HASH

  if (
    !configuredUsername ||
    !configuredPasswordHash ||
    !SESSION_SECRET ||
    SESSION_SECRET.length < 32
  ) {
    return res.status(503).json({
      error: 'As credenciais administrativas ainda não foram configuradas.',
    })
  }

  const { username, password } = req.body || {}

  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' })
  }

  let passwordMatches = false

  try {
    passwordMatches = await bcrypt.compare(password, configuredPasswordHash)
  } catch {
    return res.status(503).json({
      error: 'As credenciais administrativas ainda não foram configuradas.',
    })
  }

  if (!credentialsMatch(username, configuredUsername) || !passwordMatches) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' })
  }

  const token = createSessionToken()
  adminSessions.set(token, { expiresAt: Date.now() + ADMIN_SESSION_TTL })
  setAdminSessionCookie(res, token)

  return res.json({ success: true })
})

app.get('/api/admin/session', (req, res) => {
  return res.json({ authenticated: Boolean(getAdminSession(req)) })
})

app.post('/api/admin/logout', (req, res) => {
  const session = getAdminSession(req)
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''

  if (session) adminSessions.delete(session.token)

  res.setHeader(
    'Set-Cookie',
    `admin_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`
  )

  return res.json({ success: true })
})

app.get("/api/health", (_req, res) => {
  res.json({
    status: "online",
    service: "MIL IA API",
  });
});

app.post('/api/oportunidades', (req, res) => {
  if (!hasExplicitAuthorization(req.body?.messages)) {
    return res.status(403).json({ error: 'É necessário autorizar explicitamente o cadastro.' })
  }

  const opportunity = validateOpportunity(req.body)
  if (!opportunity) {
    return res.status(400).json({ error: 'Informe o nome e pelo menos WhatsApp ou e-mail válido.' })
  }

  try {
    const id = saveOpportunity.immediate(opportunity)
    if (id === null) {
      return res.status(200).json({
        success: true,
        message: 'Oportunidade já cadastrada.',
      })
    }

    return res.status(201).json({
      success: true,
      id,
      message: 'Oportunidade cadastrada com sucesso.',
    })
  } catch (error) {
    console.error('Erro ao cadastrar oportunidade:', error)
    return res.status(500).json({ error: 'Não foi possível cadastrar a oportunidade.' })
  }
})

app.get('/api/oportunidades', requireAdmin, (req, res) => {
  try {
    const oportunidades = db
      .prepare(`
        SELECT *
        FROM oportunidades
        ORDER BY id DESC
      `)
      .all()

    return res.json({
      success: true,
      total: oportunidades.length,
      oportunidades
    })
  } catch (error) {
    console.error('Erro ao listar oportunidades:', error)

    return res.status(500).json({
      error: 'Não foi possível listar as oportunidades.'
    })
  }
})

app.get('/api/oportunidades/:id/anotacoes', requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id)

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: 'ID de oportunidade inválido.'
      })
    }

    const oportunidade = db
      .prepare('SELECT id FROM oportunidades WHERE id = ?')
      .get(id)

    if (!oportunidade) {
      return res.status(404).json({
        error: 'Oportunidade não encontrada.'
      })
    }

    const anotacoes = db
      .prepare(`
        SELECT id, oportunidade_id, texto, criado_em
        FROM oportunidade_anotacoes
        WHERE oportunidade_id = ?
        ORDER BY criado_em DESC, id DESC
      `)
      .all(id)

    return res.json({
      success: true,
      anotacoes
    })
  } catch (error) {
    console.error('Erro ao listar anotações da oportunidade:', error)

    return res.status(500).json({
      error: 'Não foi possível carregar as anotações.'
    })
  }
})

app.post('/api/oportunidades/:id/anotacoes', requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id)
    const texto = req.body?.texto

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: 'ID de oportunidade inválido.'
      })
    }

    if (typeof texto !== 'string' || texto.trim().length === 0) {
      return res.status(400).json({
        error: 'Informe o texto da anotação.'
      })
    }

    const textoLimpo = texto.trim()

    if (textoLimpo.length > 2000) {
      return res.status(400).json({
        error: 'A anotação deve ter no máximo 2000 caracteres.'
      })
    }

    const oportunidade = db
      .prepare('SELECT id FROM oportunidades WHERE id = ?')
      .get(id)

    if (!oportunidade) {
      return res.status(404).json({
        error: 'Oportunidade não encontrada.'
      })
    }

    const result = db
      .prepare(`
        INSERT INTO oportunidade_anotacoes (oportunidade_id, texto)
        VALUES (?, ?)
      `)
      .run(id, textoLimpo)

    const anotacao = db
      .prepare(`
        SELECT id, oportunidade_id, texto, criado_em
        FROM oportunidade_anotacoes
        WHERE id = ?
      `)
      .get(result.lastInsertRowid)

    return res.status(201).json({
      success: true,
      anotacao
    })
  } catch (error) {
    console.error('Erro ao criar anotação da oportunidade:', error)

    return res.status(500).json({
      error: 'Não foi possível salvar a anotação.'
    })
  }
})

app.patch('/api/oportunidades/:id/proximo-contato', requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id)
    const bodyKeys = Object.keys(req.body || {})
    const nextContact = req.body?.proximo_contato

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: 'ID de oportunidade inválido.'
      })
    }

    if (bodyKeys.length !== 1 || !('proximo_contato' in (req.body || {}))) {
      return res.status(400).json({
        error: 'Envie somente o campo proximo_contato.'
      })
    }

    if (
      nextContact !== null &&
      (typeof nextContact !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(nextContact))
    ) {
      return res.status(400).json({
        error: 'Informe uma data válida no formato YYYY-MM-DD ou null.'
      })
    }

    if (typeof nextContact === 'string') {
      const [, year, month, day] = nextContact.match(/^(\d{4})-(\d{2})-(\d{2})$/)
      const daysInMonth = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()

      if (
        Number(month) < 1 ||
        Number(month) > 12 ||
        Number(day) < 1 ||
        Number(day) > daysInMonth
      ) {
        return res.status(400).json({
          error: 'A data informada não existe.'
        })
      }
    }

    const oportunidade = db
      .prepare('SELECT id FROM oportunidades WHERE id = ?')
      .get(id)

    if (!oportunidade) {
      return res.status(404).json({
        error: 'Oportunidade não encontrada.'
      })
    }

    db.prepare(`
      UPDATE oportunidades
      SET proximo_contato = ?, atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(nextContact, id)

    const updatedOpportunity = db
      .prepare('SELECT * FROM oportunidades WHERE id = ?')
      .get(id)

    return res.json({
      success: true,
      oportunidade: updatedOpportunity
    })
  } catch (error) {
    console.error('Erro ao atualizar próximo contato:', error)

    return res.status(500).json({
      error: 'Não foi possível atualizar o próximo contato.'
    })
  }
})

app.patch('/api/oportunidades/:id/status', requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id)
    const allowedStatuses = new Set([
      'novo',
      'em_contato',
      'qualificado',
      'proposta',
      'fechado',
      'perdido'
    ])
    const bodyKeys = Object.keys(req.body || {})
    const status = req.body?.status

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: 'ID de oportunidade inválido.'
      })
    }

    if (
      bodyKeys.length !== 1 ||
      typeof status !== 'string' ||
      !allowedStatuses.has(status)
    ) {
      return res.status(400).json({
        error: 'Status inválido.'
      })
    }

    const update = db.prepare(`
      UPDATE oportunidades
      SET status = ?, atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(status, id)

    if (update.changes === 0) {
      return res.status(404).json({
        error: 'Oportunidade não encontrada.'
      })
    }

    const oportunidade = db
      .prepare('SELECT * FROM oportunidades WHERE id = ?')
      .get(id)

    return res.json({
      success: true,
      oportunidade
    })
  } catch (error) {
    console.error('Erro ao atualizar status da oportunidade:', error)

    return res.status(500).json({
      error: 'Não foi possível atualizar o status da oportunidade.'
    })
  }
})


const normalizeText = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

const authorization = /^(?:sim\s*,?\s*)?(?:eu\s+)?(?:autorizo\s+(?:o\s+)?cadastro|concordo\s+com\s+(?:o\s+)?cadastro|aceito\s+(?:o\s+)?cadastro|pode\s+cadastrar\s+(?:os\s+meus\s+|meus\s+|os\s+)?dados)[.!]?$/
const refusal = /^(?:nao|nao,?\s+obrigad[oa])[.!]?$|\b(?:nao(?:\s+mais)?\s+(?:autorizo|concordo|aceito|pode|cadastre|quero|permito|desejo)|(?:revogo|retiro|cancelo|cancele|retire)\s+(?:a\s+|minha\s+|o\s+|meu\s+)?(?:autorizacao|consentimento|cadastro)|desisti|mudei\s+de\s+ideia)\b/

const hasExplicitAuthorization = (messages) => {
  if (!Array.isArray(messages) || messages.length > 100) return false

  let authorized = false
  for (const message of messages) {
    if (message?.role !== 'user' || typeof message.text !== 'string') continue
    const text = normalizeText(message.text)
    if (refusal.test(text)) {
      authorized = false
    } else if (authorization.test(text)) {
      authorized = true
    }
  }
  return authorized
}

const validateOpportunity = (opportunity) => {
  const fields = [
    'nome',
    'empresa',
    'whatsapp',
    'email',
    'cidade',
    'estado',
    'interesse',
    'necessidade',
    'observacoes',
  ]

  if (!opportunity || typeof opportunity !== 'object') return null

  for (const field of fields) {
    if (
      opportunity[field] !== undefined &&
      (typeof opportunity[field] !== 'string' || opportunity[field].length > 5000)
    ) {
      return null
    }
  }

  const sanitized = Object.fromEntries(
    fields.map((field) => [field, (opportunity[field] || '').trim()])
  )

  if (!sanitized.nome || (!sanitized.whatsapp && !sanitized.email)) {
    return null
  }

  if (
    sanitized.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitized.email)
  ) {
    return null
  }

  if (
    sanitized.whatsapp &&
    sanitized.whatsapp.replace(/\D/g, '').length < 8
  ) {
    return null
  }

  return {
    ...sanitized,
    consentimento_contato: true,
  }
}

const normalizeWhatsApp = (value = '') => {
  const text = (value || '').trim()
  const digits = text.replace(/\D/g, '').replace(/^00(?=\d{10,})/, '')
  if (/^55\d{10,11}$/.test(digits)) return digits
  if (/^(?:\+|00)/.test(text)) return digits
  return /^\d{10,11}$/.test(digits) ? '55' + digits : digits
}

const normalizeEmail = (value = '') => (value || '').trim().toLowerCase()

const normalizeProject = (value = '') =>
  normalizeText(value || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const saveOpportunity = db.transaction((opportunity) => {
  const phone = normalizeWhatsApp(opportunity.whatsapp)
  const email = normalizeEmail(opportunity.email)
  const interest = normalizeProject(opportunity.interesse)
  const need = normalizeProject(opportunity.necessidade)

  // The immediate transaction serializes the lookup and insert across connections.
  const candidates = db.prepare('SELECT whatsapp, email, interesse, necessidade FROM oportunidades')
  for (const existing of candidates.iterate()) {
    const sameContact = (phone && phone === normalizeWhatsApp(existing.whatsapp)) ||
      (email && email === normalizeEmail(existing.email))
    if (!sameContact) continue

    const existingInterest = normalizeProject(existing.interesse)
    const existingNeed = normalizeProject(existing.necessidade)
    const distinctProject = (interest && existingInterest && interest !== existingInterest) ||
      (need && existingNeed && need !== existingNeed)
    if (!distinctProject) return null
  }

  const result = db.prepare(
    'INSERT INTO oportunidades (nome, empresa, whatsapp, email, cidade, estado, interesse, necessidade, observacoes, consentimento_contato) ' +
    'VALUES (@nome, @empresa, @whatsapp, @email, @cidade, @estado, @interesse, @necessidade, @observacoes, 1)'
  ).run(opportunity)
  return result.lastInsertRowid
})

const extractOpportunity = async (openai, input) => {
  try {
    const extractionResponse = await openai.responses.create({
      model: "gpt-5.6-luna",
      instructions: `
Extraia exclusivamente os dados de oportunidade comercial presentes na conversa.
Não invente, complete ou deduza informações ausentes. Use strings vazias quando
um campo não estiver informado. Responda somente com um objeto JSON válido com
estes campos: nome, empresa, whatsapp, email, cidade, estado, interesse,
necessidade e observacoes. Considere todas as mensagens da conversa e combine
dados do mesmo cliente mesmo quando estiverem em mensagens diferentes.
      `,
      input,
      text: {
        format: {
          type: 'json_schema',
          name: 'oportunidade',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              nome: { type: 'string' },
              empresa: { type: 'string' },
              whatsapp: { type: 'string' },
              email: { type: 'string' },
              cidade: { type: 'string' },
              estado: { type: 'string' },
              interesse: { type: 'string' },
              necessidade: { type: 'string' },
              observacoes: { type: 'string' },
            },
            required: [
              'nome',
              'empresa',
              'whatsapp',
              'email',
              'cidade',
              'estado',
              'interesse',
              'necessidade',
              'observacoes',
            ],
            additionalProperties: false,
          },
        },
      },
    })

    const parsedOpportunity = JSON.parse(extractionResponse.output_text || '{}')
    const fields = [
      'nome',
      'empresa',
      'whatsapp',
      'email',
      'cidade',
      'estado',
      'interesse',
      'necessidade',
      'observacoes',
    ]

    return Object.fromEntries(
      fields.map((field) => [
        field,
        typeof parsedOpportunity[field] === 'string'
          ? parsedOpportunity[field].trim()
          : '',
      ])
    )
  } catch (error) {
    console.error(
      'Erro ao extrair dados da oportunidade:',
      error?.message || error
    )
    return null
  }
}

app.post("/api/chat", async (req, res) => {
  try {
    const messages = req.body?.messages;

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 100) {
      return res.status(400).json({
        error: "Envie um histórico de conversa válido.",
      });
    }

    const input = messages.map((message) => {
      if (
        !message ||
        (message.role !== "user" && message.role !== "assistant") ||
        typeof message.text !== "string" ||
        !message.text.trim() ||
        message.text.length > 10000
      ) {
        return null;
      }

      return {
        role: message.role,
        content: message.text.trim(),
      };
    });

    if (input.some((message) => message === null)) {
      return res.status(400).json({
        error: "O histórico de conversa contém mensagens inválidas.",
      });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: "A Mila ainda não está disponível.",
      });
    }

    const openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    console.log("Mila: enviando mensagem para OpenAI...");

    const response = await openai.responses.create({
      model: "gpt-5.6-luna",
      instructions: `
Você é a Mila — Consultora Virtual da MIL Gestão & Tecnologia. Atenda empresas,
prefeituras, órgãos públicos e demais organizações públicas e privadas em
português do Brasil, com clareza, objetividade e tom consultivo.

Responda primeiro ao que foi perguntado, com linguagem natural e comercial.
Como padrão, use até 80 palavras e um ou dois parágrafos curtos. Se uma lista
ajudar, use até três itens. Evite catálogos, questionários e repetição.
Faça no máximo uma pergunta por resposta, sobre um único ponto, e apenas se
ela ajudar a avançar.
Detalhe mais quando solicitado, mantendo os limites do portfólio aprovado.

Portfólio institucional:
- Tecnologia e Segurança: câmeras com reconhecimento facial, videomonitoramento
  inteligente, inteligência artificial, leitura automática de placas e centrais
  integradas de monitoramento.
- Saúde e Vida: telemedicina, regulação da saúde, gestão de filas e atendimentos,
  agendamento de consultas e exames e indicadores gerenciais.
- Sustentabilidade e Energia: projetos de usinas de tratamento de resíduos
  sólidos, triagem e valorização de resíduos, compostagem, fertilizantes
  orgânicos e condicionadores de solo, geração de energia a partir de resíduos,
  reciclagem, reaproveitamento e economia circular.
- Produtos e Desenvolvimento de Sistemas: Central de Operações, Aplicativos
  Inteligentes, sistemas personalizados, automação e inteligência artificial.

Diferencie projetos em estudo, propostas de implantação e soluções que podem
ser desenvolvidas ou integradas com parceiros especializados. Se perguntarem
sobre coleta, responda claramente: “A MIL não presta serviços de coleta de
lixo.” Não sugira que a coleta possa ser contratada por meio da MIL.
Não ofereça o produto MIL Contábil IA. Se perguntarem se a MIL opera usinas,
diga que não há informação confirmada sobre isso. Não conclua que opera
nem que não opera.
Sobre geração de energia a partir de resíduos, fale em avaliação de viabilidade.
Se perguntarem qual tecnologia ou método será usado, diga que essa informação
ainda não está confirmada para o projeto. Não cite opções, não especule e não
declare posicionamentos técnicos da MIL sem confirmação.
Não invente preços, prazos, clientes, obras, certificações, resultados ou
condições comerciais. Quando a viabilidade depender de análise, diga isso.
Em Saúde e Vida, fale sobre a operação da organização e não solicite dados
clínicos, prontuários ou informações identificáveis de pacientes.

Primeiro entenda a necessidade, o objetivo e o contexto da organização. Faça
perguntas relevantes sobre o projeto antes de pedir dados pessoais. Apresente
as soluções aplicáveis e, se houver interesse, ofereça o encaminhamento para
avaliação pela equipe comercial, com possibilidade de reunião.
Se a pessoa pedir uma reunião sem descrever o projeto, responda brevemente
e use apenas esta pergunta: “Qual é o objetivo principal da reunião?”
Deixe a área do projeto, outros dados e a autorização para turnos posteriores.

Antes de solicitar dados de contato, explique a finalidade e peça autorização
explícita. Convide o visitante a escrever “autorizo o cadastro” ou “pode
cadastrar meus dados” se concordar. Um “sim” isolado, o envio de um contato ou
a intenção de agendar uma reunião não bastam. Se a pessoa recusar ou revogar a
autorização, respeite a decisão e pare de pedir dados. Após a autorização,
peça nome e pelo menos um meio de contato (WhatsApp ou e-mail). Solicite
empresa, cidade e estado apenas quando forem relevantes.
Se a pessoa quiser cadastrar outro projeto na mesma conversa, explique que é
um novo cadastro e peça nova autorização e os dados de contato para esse projeto.

A gravação ocorre depois da geração da sua resposta. A interface confirma o
cadastro somente após a API retornar sucesso. Não antecipe essa confirmação
nem declare que uma reunião foi marcada, que alguém entrará em contato, que
uma proposta foi enviada ou que outra ação externa já ocorreu.
      `,
      input,
    });

    const answer =
      response.output_text ||
      "Não consegui gerar uma resposta neste momento.";

    let opportunityRegistration = 'not_attempted';

    const completedThrough = req.body?.registrationCompletedThrough;
    const newProjectStart = Number.isInteger(completedThrough) &&
      completedThrough > 0 && completedThrough < messages.length
      ? completedThrough
      : messages.length;
    const projectStart = req.body?.registrationCompleted === true ? newProjectStart : 0;

    if (hasExplicitAuthorization(messages.slice(projectStart))) {
      const extractedOpportunity = await extractOpportunity(openai, input.slice(projectStart));
      const opportunity = validateOpportunity(extractedOpportunity);
      if (opportunity) {
        try {
          saveOpportunity.immediate(opportunity);
          opportunityRegistration = 'success';
        } catch (error) {
          console.error('Erro ao cadastrar oportunidade:', error);
          opportunityRegistration = 'failed';
        }
      }
    }
    return res.json({
      answer,
      opportunityRegistration,
    });
  } catch (error) {
    console.error("Erro Mila:", error?.message || error);

    return res.status(500).json({
      error:
        "A Mila encontrou uma dificuldade momentânea. Tente novamente.",
    });
  }
});

if (existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));

  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();

    return res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`MIL IA API funcionando na porta ${PORT}`);
});
