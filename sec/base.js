// Utilidades e dados guardados (dados.json)
import { readFileSync, writeFileSync, renameSync } from 'node:fs'

export const numero = (jid) => String(jid || '').split('@')[0].split(':')[0]

let dados = { ia: true, bloqueados: [], grupos: {} }
try {
    dados = { ...dados, ...JSON.parse(readFileSync('dados.json', 'utf8')) }
} catch (erro) {
    if (erro.code !== 'ENOENT') console.log('dados.json ilegível, a começar de novo:', erro.message)
}

export const estado = dados

export function guardarDados() {
    try {
        writeFileSync('dados.tmp', JSON.stringify(dados, null, 2))
        renameSync('dados.tmp', 'dados.json')
    } catch (erro) {
        registar('a guardar dados', erro)
    }
}

export function grupo(jid) {
    dados.grupos[jid] ||= { ia: 'chamada', antilink: false, boasVindas: false, avisos: {} }
    return dados.grupos[jid]
}

export const stats = { inicio: Date.now(), mensagens: 0, respostasIA: 0, erros: [] }

export function registar(onde, erro) {
    const texto = String(erro?.message || erro).slice(0, 300)
    console.log(`⚠️ Erro ${onde}: ${texto}`)
    stats.erros.push(`${new Date().toISOString().slice(11, 19)} ${onde}: ${texto}`)
    if (stats.erros.length > 10) stats.erros.shift()
}

// Map com tamanho máximo, para a memória não crescer sem fim
export function limitar(mapa, max) {
    while (mapa.size > max) mapa.delete(mapa.keys().next().value)
}
