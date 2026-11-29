# Rascunho de Seções para Incorporar ao `project3/README.md`

Abaixo estão os blocos prontos em Markdown para colar diretamente nas seções correspondentes do arquivo [`project3/README.md`](../../README.md).

---

## 1. Para a seção `## Demonstração Executável`

Substituir `> A completar: link da aplicação.` por:

```markdown
Aplicação local **Paciente Virtual Clínico** (React + FastAPI):
- Código-fonte e instruções de execução local: [`src/app/README.md`](src/app/README.md) (`project3/src/app/`)
```

---

## 2. Para a seção `### Aplicação` (dentro de `## Resultados`)

Substituir `> A completar (Henrique): paciente virtual.` por:

```markdown
### Aplicação: Paciente Virtual para Treinamento Diagnóstico

Para demonstrar a utilidade prática do grafo de conhecimento clínico extraído nas Etapas 2 e 3, construímos uma aplicação web local (**FastAPI + React/Vite/Tailwind**) em [`src/app/`](src/app/) que transforma cada subgrafo de relato clínico do MultiCaRe em uma simulação interativa de consulta médica em português.

O diferencial arquitetural da aplicação é usar **o próprio grafo como motor de estado e barreira contra alucinações**, em vez de um chat livre com LLM:

1. **Unificação das Etapas 2 e 3 em memória (`graph_loader.py`):** Ao subir o backend, o sistema carrega o grafo base da V3 (`project2/outputs/full/v3/`) e o enriquece com as fases temporais classificadas pelo Gemini (`fases_com_llm.csv`, `phase_source = llm`), com as relações clínicas `INDICATES` e `TREATS` validadas na Etapa 3 (`relacoes_com_llm.csv`) e com as entidades não sobrepostas extraídas pelo BiomedBERT e pelo LLM (`entity_source = bert | llm`), filtrando menções negadas.
2. **Controle progressivo de visibilidade (`session.py`):**
   - **Apresentação inicial:** Apenas sintomas das fases iniciais (`APRESENTACAO` / `ANTECEDENTE`) ficam visíveis no início da consulta.
   - **Exames sob demanda:** Nós do tipo `Exam` permanecem ocultos até que o estudante os solicite explicitamente no painel de prontuário (com *matching* bilíngue PT/EN por substring normalizada, sinônimos clínicos e *fallback* semântico via `gemini-3.5-flash-lite`).
   - **Proteção do gabarito:** Nós de `Condition` e `Treatment` nunca entram no prompt do paciente virtual e têm suas menções literais mascaradas nas evidências durante a anamnese.
3. **Debriefing clínico e inspeção visual do subgrafo (`DebriefingGraph.jsx`):** Ao submeter a hipótese diagnóstica e a conduta terapêutica, o estudante recebe notas (0–100) e feedback estruturado fundamentado nas relações `INDICATES` e `TREATS` do caso, seguidos de um visualizador interativo (`react-force-graph-2d`) que contrasta fatos investigados, exames/sintomas omitidos, condições alvo e tratamentos, exibindo ao clicar em cada nó sua fase temporal, `phase_source` e `entity_source`.
```

---

## 3. Para a tabela `## Como Modelos de Linguagem foram Usados`

Substituir a linha `| > a completar (aplicação) | | |` pelas três linhas abaixo:

```markdown
| Simulação de paciente virtual (aplicação) | Gemini `gemini-3.5-flash-lite` | temperatura 0, prompt em 1ª pessoa em português estritamente ancorado apenas nos nós visíveis da sessão no grafo |
| Mapeamento bilíngue de pedidos de exame (aplicação) | Gemini `gemini-3.5-flash-lite` | temperatura 0, *fallback* em JSON mapeando solicitações em PT/EN aos nós `Exam` ocultos do subgrafo do caso |
| Avaliação diagnóstica e de conduta no debriefing (aplicação) | Gemini `gemini-3.5-flash-lite` | temperatura 0, saída estruturada em JSON comparando a submissão do estudante (PT/EN) às condições, tratamentos e arestas `INDICATES`/`TREATS` do grafo |
```
