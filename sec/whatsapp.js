// Estado partilhado da ligação e funções de envio
import { numero, limitar } from './base.js'

export let sock
export const usarSocket = (novo) => { sock = novo }

export const enviadas = new Map() // id -> mensagem (para reenvios do WhatsApp)
export const metas = new Map()    // dados dos grupos em cache

export async function metadadosDe(chat) {
    const guardado = metas.get(chat)
    if (guardado && Date.now() - guardado.quando < 5 * 60000) return guardado.dados
    const dados = await sock.groupMetadata(chat)
    metas.set(chat, { dados, quando: Date.now() })
    return dados
}

export const idsDoMembro = (p) => [p.id, p.phoneNumber, p.lid].filter(Boolean).map(numero)
export const meusIds = () => [sock.user?.id, sock.user?.lid].filter(Boolean).map(numero)

export async function enviar(chat, conteudo, opcoes) {
    const m = await sock.sendMessage(chat, conteudo, opcoes)
    if (m?.key?.id) {
        enviadas.set(m.key.id, m.message)
        limitar(enviadas, 1000)
    }
    return m
}
