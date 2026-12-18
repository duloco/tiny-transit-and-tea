# Tiny Transit & Tea

[![Jogar Agora](https://img.shields.io/badge/▶_Jogar_Agora-GitHub_Pages-c95d46?style=for-the-badge)](https://duloco.github.io/tiny-transit-and-tea/)

Um **cozy game sandbox isométrico** feito com **Three.js + TypeScript + Vite**, onde você constrói uma maquete ferroviária aconchegante com montanhas, túneis, pontes, viadutos, vilarejos e uma Maria Fumaça circulando pelos trilhos.

## Funcionalidades
- **Ferrovia completa:** trilhos retos, curvas, cruzamentos, bifurcações com chave seletora (switch), rampas e túneis subterrâneos com modo Raio-X (níveis `0` a `+5`).
- **Pontes & Viadutos:** ponte plana sobre rios, viadutos elevados em andares sobre trilhos/terreno e rampas de ponte.
- **Terraformação:** 6 níveis de elevação (água até picos nevados), cumes contínuos com 4 variações de neve e rampas triangulares de esquina.
- **Estruturas & Decoração:** Casa, Casa de Chá, Padaria, Estufa, Observatório, Árvores e Lanternas com iluminação dinâmica.
- **Atmosfera & Áudio:** Manhã, Outono e Crepúsculo, clima de **Chuva** e **Neve**, áudio procedural Web Audio e Modo Foto (`.png`).
- **Persistência & Mobile:** salvamento automático (`localStorage`), Undo/Redo, Exportar/Importar `.json` e suporte a gestos touch (pinça para zoom e arraste com 2 dedos).

## Controles
- **Desktop:** `WASD` / arrastar (no modo Inspecionar) para mover · `Scroll` para zoom (ou girar peça/rampa) · `Q/E` para girar câmera 90° · `R` para girar peça · `X` para Raio-X · `F` para Modo Foto · `Ctrl+Z` / `Ctrl+Y` para Desfazer/Refazer.
- **Mobile:** pinça com 2 dedos para zoom · arraste com 2 dedos para mover · botões na tela para girar câmera e peças.

## Rodando localmente
```bash
npm install
npm run dev
```

## Build para produção
```bash
npm run build
```
O projeto já está configurado com `base: './'` em `vite.config.ts` e workflow automático em `.github/workflows/deploy.yml` para publicação no **GitHub Pages**.

## Licença
Distribuído sob a **PolyForm Noncommercial License 1.0.0** (veja [LICENSE](./LICENSE)): uso, download e modificações são permitidos apenas para **fins não comerciais**. Qualquer venda ou uso comercial por terceiros é proibido sem autorização do autor.
