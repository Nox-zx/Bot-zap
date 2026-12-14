// Recebe cada mensagem e decide o que fazer
import { normalizeMessageContent, proto } from '@whiskeysockets/baileys'
import config from '../config.js'
import { numero, estado, grupo, stats, registar, limitar } from './base.js'
import { COMANDOS, painel } from './comandos.js'
import { lembrar, responderComIA } from './conversa.js'
import { sock, enviadas, enviar, metadadosDe, idsDoMembro, meusIds } from './whatsapp.js'

const vistas = new Map()    // ids já tratados
const conversas = new Map() // últimas linhas de cada grupo (!resumo)
const esperas = new Map()
const pausados = new Map()
const ultimaIntervencao = new Map()

const eDono = (n) => config.DONOS.includes(n)

async function executarComando(ctx, linha) {
    const { chat, msg, dono, emGrupo, contexto } = ctx
    const [, palavra = '', texto = ''] = linha.match(/^!(\S*)\s*([\s\S]*)$/) || []
    const nome = palavra.toLowerCase()
    const responder = (text) => enviar(chat, { text }, { quoted: msg })

    const eMenu = ['menu', 'painel', 'ajuda'].includes(nome)
    const comando = Object.hasOwn(COMANDOS, nome) ? COMANDOS[nome] : null
    if (!eMenu && !comando) return

    try {
        const metadados = emGrupo ? await metadadosDe(chat) : null
        const membro = (ids) => metadados?.participants.find((p) => idsDoMembro(p).some((n) => ids.includes(n)))
        const admin = dono || Boolean(membro(ctx.ids)?.admin)

        if (eMenu) return await responder(painel(dono, emGrupo && admin))
        if (comando.nivel === 'dono' && !dono) return await responder('esse é só para o meu dono')
        if ((comando.nivel === 'grupo' || comando.soGrupo) && !emGrupo) return await responder('esse só funciona em grupos')
        if (comando.nivel === 'grupo' && !admin) return await responder('só admins do grupo')
        if (comando.botAdmin && !membro(meusIds())?.admin) return await responder('preciso de ser admin do grupo')

        // alvo: menção, resposta ou número escrito
        const digitos = texto.replace(/\D/g, '')
        let idsAlvo = (contexto?.mentionedJid || []).map(numero)
        if (!idsAlvo.length && contexto?.participant) idsAlvo = [numero(contexto.participant)]
        if (!idsAlvo.length && digitos.length >= 9) idsAlvo = [digitos]
        const alvo = membro(idsAlvo)

        await comando.executar({
            ...ctx, sock, texto, args: texto.split(/\s+/).filter(Boolean), responder, enviar, metadados,
            alvo, idsAlvo: alvo ? idsDoMembro(alvo) : idsAlvo, eDono,
            protegido: (p) => p.admin === 'superadmin' || idsDoMembro(p).some((n) => eDono(n) || meusIds().includes(n)),
            conversa: conversas.get(chat) || [],
            citada: contexto?.stanzaId && {
                remoteJid: chat, id: contexto.stanzaId, participant: contexto.participant,
                fromMe: meusIds().includes(numero(contexto.participant))
            }
        })
    } catch (erro) {
        registar(`no comando !${nome}`, erro)
        await responder('não consegui fazer isso agora').catch((e) => registar('a avisar da falha', e))
    }
}

export async function tratar(msg) {
    const chat = msg.key.remoteJid
    if (!chat || chat === 'status@broadcast' || chat.endsWith('@newsletter') || chat.endsWith('@broadcast')) return
    if (!msg.message) {
        if (msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT) {
            console.log('Mensagem não decifrada:', msg.messageStubParameters?.[0] || '')
        }
        return
    }
    if (enviadas.has(msg.key.id) || vistas.has(msg.key.id)) return
    vistas.set(msg.key.id, 1)
    limitar(vistas, 2000)
    // não responde a mensagens antigas acumuladas enquanto esteve desligado
    if (Number(msg.messageTimestamp) * 1000 < stats.inicio - 60000) return

    const conteudo = normalizeMessageContent(msg.message)
    const texto = (
        conteudo?.conversation || conteudo?.extendedTextMessage?.text ||
        conteudo?.imageMessage?.caption || conteudo?.videoMessage?.caption || ''
    ).trim()
    if (!texto) return

    const emGrupo = chat.endsWith('@g.us')
    const contexto = (conteudo.extendedTextMessage || conteudo.imageMessage || conteudo.videoMessage)?.contextInfo
    const k = msg.key
    const ids = (k.fromMe ? meusIds() : [emGrupo ? k.participant : k.remoteJid, emGrupo ? k.participantAlt : k.remoteJidAlt])
        .filter(Boolean).map(numero)
    // fromMe = escrito no próprio telefone do bot
    const dono = k.fromMe || ids.some(eDono)

    stats.mensagens++
    console.log(`Mensagem (${emGrupo ? 'grupo' : 'privado'}${k.fromMe ? ', minha' : ''})`)

    if (!dono && ids.some((n) => estado.bloqueados.includes(n))) return

    const ctx = { chat, msg, dono, emGrupo, ids, contexto }
    if (texto.startsWith('!')) return executarComando(ctx, texto)

    if (k.fromMe) {
        if (config.PAUSA_MS > 0) pausados.set(chat, Date.now() + config.PAUSA_MS)
        return
    }

    const nome = dono ? 'Noah (criador)' : (msg.pushName || 'Alguém').replace(/[():\n]/g, ' ').slice(0, 30)
    const linha = emGrupo ? `${nome}: ${texto}` : texto

    if (emGrupo) {
        const lista = conversas.get(chat) || []
        lista.push(linha.slice(0, 300))
        if (lista.length > 60) lista.shift()
        conversas.set(chat, lista)
        limitar(conversas, 100)

        const opcoes = grupo(chat)
        if (opcoes.antilink && !dono && /(https?:\/\/|chat\.whatsapp\.com\/|wa\.me\/)/i.test(texto)) {
            const metadados = await metadadosDe(chat)
            const de = (lista2) => metadados.participants.find((p) => idsDoMembro(p).some((n) => lista2.includes(n)))
            if (!de(ids)?.admin && de(meusIds())?.admin) {
                await sock.sendMessage(chat, { delete: k })
                await enviar(chat, { text: 'links não são permitidos aqui' })
                return
            }
        }
    }

    if ((pausados.get(chat) || 0) > Date.now()) return

    let chamado = false
    if (emGrupo) {
        const modo = grupo(chat).ia
        if (modo === 'off') return
        const eu = meusIds()
        chamado = /\bbot\b/i.test(texto) ||
            [...(contexto?.mentionedJid || []), contexto?.participant].some((j) => j && eu.includes(numero(j)))
        if (!chamado && modo !== 'ativa') return
    }

    lembrar(chat, 'user', linha)

    // junta mensagens coladas; uma chamada no grupo não se perde com a mensagem seguinte
    const anterior = esperas.get(chat)
    clearTimeout(anterior?.temporizador)
    const pedido = anterior?.pedido.chamado && !chamado ? anterior.pedido : { chat, msg, dono, emGrupo, chamado }
    esperas.set(chat, {
        pedido,
        temporizador: setTimeout(() => {
            esperas.delete(chat)
            if (emGrupo && !pedido.chamado) {
                if (Date.now() - (ultimaIntervencao.get(chat) || 0) < 30000) return
                ultimaIntervencao.set(chat, Date.now())
            }
            responderComIA(pedido)
        }, 700)
    })
}
