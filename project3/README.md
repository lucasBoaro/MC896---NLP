# Projeto `Extração de Grafos de Conhecimento de Relatos de Caso Clínico com Modelos de Linguagem`
# Project `Knowledge Graph Extraction from Clinical Case Reports with Language Models`

## Slides

> A completar: link para `assets/slides/apresentacao-projeto3.pdf`.

## Demonstração Executável

Notebooks do Google Colab (instruções em [`src/README.md`](src/README.md)):

- [Fases temporais com LLM](pipelines/notebooks/fases_llm_gemini.ipynb)
- [Fases temporais com embeddings](pipelines/notebooks/fases_embeddings.ipynb)
- [Relações com LLM](pipelines/notebooks/relacoes_llm_gemini.ipynb)

> A completar: link da aplicação.

## Metodologia

A etapa 3 parte do extrator dos Projetos 1 (regras) e 2 (n-gramas, PMI e aprendizado de máquina clássico) e pergunta, frente por frente, o que um modelo de linguagem acrescenta. Para que a comparação seja direta, cada frente usa **a mesma referência de avaliação da etapa 2** e só acrescenta linhas novas à tabela que já existia.

| Frente | Referência (da etapa 2) | Métodos novos |
|---|---|---|
| Entidades | entidades da V2 nos 11 casos de avaliação | > a completar |
| Relações | 97 pares exame–condição e tratamento–condição rotulados à mão | LLM zero-shot e combinações com regras e Naive Bayes |
| Linha do tempo | 108 eventos com fase anotada nos 11 casos de avaliação | embeddings de frase e LLM zero-shot |

O modelo de linguagem usado é o **Gemini (`gemini-3.5-flash-lite`)**, pela API gratuita do Google AI Studio, com temperatura 0. Ele foi escolhido por ser gratuito e por ser de outra empresa que não a do assistente que fez a anotação preliminar das fases, o que evita avaliar um modelo contra uma referência produzida por um modelo parecido. Todas as respostas foram guardadas em CSV (`data/interim/`), o que torna os resultados reproduzíveis sem novas chamadas.

### Linha do tempo: fase de cada evento

Na etapa 2, cada evento do grafo (sintoma, exame, condição ou tratamento) recebe uma de quatro fases do relato: `ANTECEDENTE`, `APRESENTACAO`, `CURSO` ou `SEGUIMENTO`. Regras seguras rotulam parte dos eventos e uma regressão logística sobre n-gramas do contexto preenche o resto. Na etapa 3 testamos duas substituições para essa regressão:

1. **Embeddings de frase.** A frase do evento, com as expressões usadas pelas regras apagadas e a entidade entre colchetes, é codificada por dois modelos: `all-MiniLM-L6-v2` (geral) e `S-PubMedBert-MS-MARCO` (biomédico). Uma regressão logística é treinada com os mesmos 331 eventos rotulados por regra dos casos de desenvolvimento, com e sem as demais características da etapa 2 (tipo e termo da entidade, posição no relato, fase dos vizinhos). A regularização é escolhida por validação cruzada agrupada por caso, nunca olhando a referência.
2. **LLM zero-shot.** O Gemini recebe a definição das quatro fases, **o relato inteiro**, a frase com a entidade marcada e responde uma palavra.

~~~python
f"Full case report:\n\"\"\"\n{texto[linha.case_id]}\n\"\"\"\n\n"
f"Sentence (the event is in brackets):\n{linha.frase}\n\n"
f"Event: {linha.termo} ({linha.tipo})\nPhase:"
~~~

### Relações entre entidades

Os 97 pares da etapa 2 (54 exame–condição para `INDICATES` e 43 tratamento–condição para `TREATS`, 71 relações verdadeiras) são apresentados ao Gemini com o relato inteiro, a frase com as entidades marcadas e uma pergunta de sim ou não. O LLM não recebe nenhum exemplo dos pares (zero-shot), então todos servem de teste. Além do LLM sozinho, avaliamos três combinações definidas antes de ver o resultado: regras OU LLM; LLM E Naive Bayes; regras OU (LLM E Naive Bayes).

### Entidades

> A completar (Lucas): BiomedBERT com rótulos fracos do léxico e com o MACCROBAT.

### Confronto com Trabalho Anterior

**Linha do tempo (108 eventos anotados):**

| Estratégia | Cobertura | Acertos | Acurácia | F1 macro |
|---|---:|---:|---:|---:|
| Regras (etapa 2) | 41/108 (38%) | 33 | 0,805 | 0,777 |
| Regras + LR n-gramas (etapa 2) | 80/108 (74%) | 62 | 0,775 | 0,763 |
| Regras + LR MiniLM | 82/108 (76%) | 52 | 0,634 | 0,595 |
| Regras + LR PubMedBERT | 54/108 (50%) | 38 | 0,704 | 0,728 |
| Regras + LR MiniLM + entidade/posição/vizinhos | 101/108 (94%) | 67 | 0,663 | 0,651 |
| Regras + LR PubMedBERT + entidade/posição/vizinhos | 103/108 (95%) | 67 | 0,650 | 0,639 |
| Regras + LLM | 108/108 (100%) | 77 | 0,713 | 0,696 |
| **LLM sozinho** | **108/108 (100%)** | **80** | 0,741 | 0,729 |

**Relações (97 pares rotulados):**

| Relação | Método | Precisão | Revocação | F1 | Acurácia |
|---|---|---:|---:|---:|---:|
| INDICATES | Regras (etapa 1) | 1,000 | 0,571 | 0,727 | 0,667 |
| INDICATES | Regras + gatilhos PMI (etapa 2) | 0,935 | 0,690 | 0,795 | 0,722 |
| INDICATES | Naive Bayes (etapa 2) | 0,769 | 0,952 | 0,851 | 0,741 |
| INDICATES | **LLM** | 0,905 | 0,905 | **0,905** | **0,852** |
| INDICATES | Regras OU (LLM E Naive Bayes) | 0,902 | 0,881 | 0,892 | 0,833 |
| TREATS | Regras (etapa 1) | 0,944 | 0,586 | 0,723 | 0,698 |
| TREATS | Naive Bayes (etapa 2) | 0,806 | 0,862 | 0,833 | 0,767 |
| TREATS | LLM | 0,862 | 0,862 | 0,862 | 0,814 |
| TREATS | **Regras OU LLM** | 0,867 | 0,897 | **0,881** | **0,837** |

Tabelas completas: [`outputs/evaluation/fases/`](outputs/evaluation/fases/) e [`outputs/evaluation/relations/`](outputs/evaluation/relations/).

## Trabalhos Estudados

> A completar.

## Fonte de Dados Adicionais

> A completar (MACCROBAT e MultiCaRe completo).

## Modelo Lógico

> A completar. A fase continua sendo um atributo do nó de evento (`phase`), agora com `phase_source = llm` quando vem do modelo de linguagem.

## Análises que podem ser realizadas

> A completar.

## Ferramentas

- **Google Colab** para todos os experimentos.
- **Gemini API** (`google-genai`), modelo `gemini-3.5-flash-lite`, camada gratuita. O modelo `gemini-3.5-flash` completo foi testado, mas deu muitos erros de limite na camada gratuita; os modelos 2.5 não estavam disponíveis para contas novas.
- **sentence-transformers** para os embeddings (MiniLM e PubMedBERT).
- **scikit-learn** para as regressões logísticas e as métricas, reaproveitando o código da etapa 2 (`project2/src/fases_temporais.py`).

## Resultados

### Linha do tempo

1. **O LLM posiciona todos os eventos e acerta 18 a mais que a etapa 2** (80 contra 62), com acurácia só 3 pontos menor (0,741 contra 0,775).
2. **"Regras primeiro" não ajuda.** Nos 41 eventos que as regras decidem, o LLM acerta 36 e as regras 33. Por isso o LLM sozinho fica acima de regras + LLM, o contrário do que esperávamos.
3. **Embeddings de frase cobrem mais, mas erram mais.** Com as características da etapa 2, chegam a 95% de cobertura e 67 acertos, mas a acurácia cai para 0,65. O modelo biomédico não supera o geral. Na validação cruzada com rótulos de regra eles empatam com a etapa 2 (0,74 contra 0,734); só caem na referência, que inclui eventos sem regra.
4. **A fase é uma propriedade do documento, não da frase.** O embedding de uma frase representa do que ela fala (um exame, um sintoma), não quando acontece. A projeção t-SNE mostra isso: só a apresentação forma grupos. O LLM, que lê o relato inteiro, é o único método que melhora.

![Projeção t-SNE dos embeddings PubMedBERT, cor = fase dada pela regra](assets/images/tsne_fases.png)

5. **Mais da metade dos erros do LLM (15 de 28) está num caso só**, o PMC9529523_01: a paciente volta um ano depois com toxicidade da hidroxicloroquina, e o LLM classifica a investigação dessa readmissão como `CURSO`, enquanto a referência diz `SEGUIMENTO`. Fora desse caso, o LLM acerta 84%. É uma questão de definição, já que a readmissão é o episódio principal do relato; o grupo revisou a referência e manteve `SEGUIMENTO`.

### Relações

1. **O LLM é o melhor método isolado nas duas relações.** Em `INDICATES`, F1 0,905 contra 0,851 do Naive Bayes, com precisão 0,905 (o Naive Bayes dizia "sim" para quase tudo). Em `TREATS`, F1 0,862 contra 0,833.
2. **Regras e LLM se completam em `TREATS`:** regras OU LLM chega a F1 0,881. Em `INDICATES` as regras não acrescentam nada, porque o LLM já aceita todos os 24 pares que elas aceitam.
3. **Exigir concordância com o Naive Bayes piora:** "LLM E Naive Bayes" perde revocação sem ganhar precisão.
4. **Os erros são equilibrados** (8 falsos positivos e 8 falsos negativos em 97). Parte dos falsos negativos é discutível na própria referência: em "packed red blood cells and platelets for worsening anemia and thrombocytopenia, respectively", o LLM diz que as hemácias não tratam a trombocitopenia, o que está correto pela palavra "respectively". Os falsos positivos típicos são coocorrências sem relação, como "hydroxychloroquine level ... (in SLE, the target level is...)".

### Aplicação

> A completar (Henrique): paciente virtual.

## Como Modelos de Linguagem foram Usados

| Tarefa | Modelo | Como |
|---|---|---|
| Fase temporal de cada evento | Gemini `gemini-3.5-flash-lite` | zero-shot, relato inteiro no prompt, uma palavra de resposta |
| Fase temporal de cada evento | MiniLM e PubMedBERT (embeddings) | representação da frase para uma regressão logística treinada com rótulos de regra |
| Relações `INDICATES` e `TREATS` | Gemini `gemini-3.5-flash-lite` | zero-shot, pergunta de sim ou não por par, relato inteiro no prompt |
| > a completar | | |

## Referências Bibliográficas

> A completar.
