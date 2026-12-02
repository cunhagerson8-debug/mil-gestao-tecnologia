import './App.css'
import logoMil from './assets/logo-mil.png'
import heroCity from './assets/hero-city.png'
import areaSafety from './assets/area-safety.png'
import areaHealth from './assets/area-health.png'
import areaSustainability from './assets/area-sustainability.png'
import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL } from './api'

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
    const [isMilAiOpen, setIsMilAiOpen] = useState(false)
    const [milAiMessage, setMilAiMessage] = useState('')

const [milAiLoading, setMilAiLoading] = useState(false)
const milAiRegistrationCompletedRef = useRef(false)

const [milAiMessages, setMilAiMessages] = useState<
  { role: 'user' | 'assistant'; text: string }[]
>([])

const milAiMessagesRef = useRef<HTMLDivElement | null>(null)

useEffect(() => {
  const chat = milAiMessagesRef.current

  if (chat) {
    chat.scrollTo({
      top: chat.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }
}, [milAiMessages, milAiLoading])

const sendMilAiMessage = async () => {
  const message = milAiMessage.trim()

  if (!message || milAiLoading) return

  const conversation = [
    ...milAiMessages,
    { role: 'user' as const, text: message },
  ]

  setMilAiMessages((prev) => [
  ...prev,
  { role: 'user', text: message },
])

  try {
    setMilAiLoading(true)


    const response = await fetch(`${API_BASE_URL}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: conversation,
        registrationCompleted: milAiRegistrationCompletedRef.current,
      }),
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data?.error || 'Erro ao consultar a MIL IA.')
    }

    const cleanAnswer = (
  data.answer || 'Não consegui gerar uma resposta.'
).replace(/\*\*/g, '')



setMilAiMessages((prev) => [
  ...prev,
  { role: 'assistant', text: cleanAnswer },
])

    if (data.opportunityRegistration === 'success') {
      milAiRegistrationCompletedRef.current = true
      setMilAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Seu cadastro foi realizado com sucesso. Obrigado pelas informações.',
        },
      ])
    } else if (data.opportunityRegistration === 'failed') {
      setMilAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Houve uma dificuldade para registrar seus dados. Podemos continuar o atendimento por aqui.',
        },
      ])
    }
    setMilAiMessage('')
  } catch (error) {
    console.error('Erro MIL IA:', error)
    setMilAiMessages((prev) => [
      ...prev,
      { role: 'assistant', text: 'Não foi possível falar com a MIL IA neste momento. Tente novamente.' },
    ])
  } finally {
    setMilAiLoading(false)
  }
}

  const openAssistant = () => {
    setMenuOpen(false)
    setIsMilAiOpen(true)
  }

  return (
    <div className="home">
      <header className="mil-header">
        <div className="mil-wrap mil-nav">
          <a className="mil-brand" href="#inicio" onClick={() => setMenuOpen(false)}>
            <img src={logoMil} alt="MIL Gestão & Tecnologia" />
          </a>
          <button className="mil-menu-button" type="button" aria-expanded={menuOpen} aria-controls="mil-menu" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? 'Fechar menu' : 'Menu'}
          </button>
          <nav id="mil-menu" aria-label="Menu principal" data-open={menuOpen}>
            {navigation.map(([id, label]) => (
              <a key={id} href={'#' + id} onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
            <a href="#mil-ia" onClick={event => { event.preventDefault(); openAssistant() }}>MIL IA</a>
            <a href="#contato" onClick={() => setMenuOpen(false)}>Contato</a>
            <button className="mil-button mil-nav-cta" type="button" onClick={openAssistant}>Solicite uma apresentação</button>
          </nav>
        </div>
      </header>

      <main>
        <section className="mil-hero" id="inicio">
          <div className="mil-hero-art" aria-hidden="true"><img src={heroCity} alt="" /></div>
          <div className="mil-wrap mil-hero-layout">
            <div className="mil-hero-copy">
              <img className="mil-hero-logo" src={logoMil} alt="MIL Gestão & Tecnologia" />
              <h1>Construindo as<br /><em>cidades do futuro.</em></h1>
              <p>Tecnologia, saúde e sustentabilidade a serviço da sociedade.</p>
              <div className="mil-actions">
                <a className="mil-button mil-primary" href="#solucoes">Conheça nossas soluções <span aria-hidden="true">›</span></a>
                <button className="mil-button" type="button" onClick={openAssistant}>Solicite uma apresentação</button>
              </div>
            </div>
          </div>
        </section>

        <section className="mil-wrap mil-about" id="empresa">
          <div><p className="mil-kicker">MIL Gestão &amp; Tecnologia</p><h2>Quem somos</h2></div>
          <div className="mil-copy">
            <p>A MIL Gestão &amp; Tecnologia é uma empresa dedicada ao desenvolvimento, planejamento e integração de soluções estratégicas para a administração pública e o setor privado.</p>
            <p>Conectamos tecnologia, conhecimento técnico e parcerias especializadas para contribuir com a modernização dos municípios e a qualidade de vida da população.</p>
          </div>
        </section>

        <section className="mil-strategy" id="solucoes">
          <div className="mil-wrap">
            <div className="mil-section-head">
              <h2>Áreas estratégicas</h2>
              <p>Soluções integradas para transformar a gestão pública e melhorar a vida das pessoas.</p>
            </div>
            <div className="mil-area-grid">
              {areas.map(({ id, title, offerings, image, icon, intro }) => (
                <article className="mil-area" id={id} key={id}>
                  <div className={'mil-visual mil-visual-' + id} aria-hidden="true">
                    <img src={image} alt="" />
                    <span className="mil-area-icon">{icon}</span>
                  </div>
                  <div className="mil-area-copy">
                    <h3>{title}</h3>
                    {intro && <p className="mil-kicker">{intro}</p>}
                    <ul>{offerings.map(item => <li key={item}>{item}</li>)}</ul>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mil-wrap mil-products" id="produtos">
          <div className="mil-section-head"><h2>Nossos produtos</h2></div>
          <div className="mil-product-grid">
            {products.map(([title, category, description, icon]) => (
              <article className="mil-product" key={title}>
                <span className="mil-product-icon" aria-hidden="true">{icon}</span>
                <div className="mil-product-copy">
                  <p className="mil-kicker">{category}</p>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <button type="button" className="mil-link" onClick={openAssistant}>Conheça o projeto <span aria-hidden="true">↗</span></button>
              </article>
            ))}
          </div>
        </section>

        <section className="mil-wrap mil-assistant" id="mil-ia">
          <div>
            <p className="mil-kicker">Assistente virtual</p>
            <h2>MIL IA</h2>
            <p>Converse com a MIL IA sobre nossas soluções e conte o que sua organização precisa.</p>
          </div>
          <button className="mil-button mil-primary" type="button" onClick={openAssistant}>Conversar com a MIL IA <span aria-hidden="true">↗</span></button>
        </section>
      </main>

      <footer className="mil-footer" id="contato">
        <div className="mil-wrap mil-footer-layout">
          <a className="mil-footer-brand" href="#inicio"><img src={logoMil} alt="MIL Gestão & Tecnologia" /></a>
          <div className="mil-footer-title"><h2>Entre em contato</h2><p>Fale com a MIL sobre o seu projeto.</p></div>
          <address>
            <a href="mailto:gersondacunha@gestao.com.br">gersondacunha@gestao.com.br</a>
            <a href="https://wa.me/5511964444343">WhatsApp (11) 96444-4343</a>
            <a href="https://milgestao.com.br">milgestao.com.br</a>
          </address>
          <button className="mil-button" type="button" onClick={openAssistant}>Solicite uma apresentação</button>
        </div>
      </footer>

      <button className="mil-chat-launcher" type="button" aria-expanded={isMilAiOpen} onClick={() => setIsMilAiOpen(!isMilAiOpen)}>
        <span className="mil-bot-icon" aria-hidden="true">✦</span><strong>MIL IA</strong>
      </button>
      {isMilAiOpen && (
        <section className="mil-chat" aria-labelledby="mil-chat-title">
          <header>
            <h2 id="mil-chat-title">MIL IA</h2>
            <button type="button" onClick={() => setIsMilAiOpen(false)} aria-label="Fechar MIL IA">×</button>
          </header>
          <div className="mil-chat-history" ref={milAiMessagesRef} role="log" aria-label="Histórico da conversa">
            {milAiMessages.length === 0 && <p>Olá, eu sou a MIL IA. Como posso ajudar seu projeto?</p>}
            {milAiMessages.map((message, index) => (
              <div key={index} className={'mil-message mil-message-' + message.role}>
                <strong>{message.role === 'user' ? 'Você' : 'MIL IA'}</strong>
                <p>{message.text}</p>
              </div>
            ))}
            {milAiLoading && <p>Pensando...</p>}
          </div>
          <form onSubmit={event => { event.preventDefault(); void sendMilAiMessage() }}>
            <label htmlFor="mil-message">Sua mensagem</label>
            <textarea id="mil-message" rows={2} value={milAiMessage} onChange={event => setMilAiMessage(event.target.value)} />
            <button className="mil-button mil-primary" type="submit" disabled={milAiLoading || !milAiMessage.trim()}>Enviar</button>
          </form>
        </section>
      )}
    </div>
  )
}

const navigation = [
  ['inicio', 'Início'], ['empresa', 'Quem somos'], ['tecnologia', 'Tecnologia'],
  ['saude', 'Saúde'], ['sustentabilidade', 'Sustentabilidade'], ['produtos', 'Produtos'],
]

const areas = [
  {
    id: 'tecnologia',
    title: 'Tecnologia e Segurança Pública',
    image: areaSafety,
    icon: '✓',
    offerings: ['Câmeras com reconhecimento facial', 'Videomonitoramento inteligente', 'Inteligência artificial', 'Leitura automática de placas', 'Centrais integradas de monitoramento'],
  },
  {
    id: 'saude',
    title: 'Saúde e Vida',
    image: areaHealth,
    icon: '+',
    offerings: ['Telemedicina', 'Regulação da saúde', 'Gestão de filas e atendimentos', 'Agendamento de consultas e exames', 'Indicadores gerenciais'],
  },
  {
    id: 'sustentabilidade',
    title: 'Gestão Ambiental e Sustentabilidade',
    image: areaSustainability,
    icon: '↻',
    intro: 'Projetos e propostas de implantação:',
    offerings: [
      'Projetos de usinas de tratamento de resíduos sólidos urbanos.',
      'Triagem e valorização de resíduos.',
      'Compostagem.',
      'Produção de fertilizantes orgânicos e condicionadores de solo.',
      'Geração de energia a partir de resíduos.',
      'Reciclagem e reaproveitamento de materiais.',
      'Economia circular.',
    ],
  },
]

const products = [
  ['Central de Operações', 'Gestão operacional', 'Gestão integrada de equipes, dispositivos, operações de campo, documentos e processos.', '◉'],
  ['Aplicativos Inteligentes', 'Aplicativos', 'Aplicativos personalizados que conectam empresas, clientes, equipes, serviços e inteligência artificial.', '▯'],
]

export default App
