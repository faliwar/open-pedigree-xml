const translations = {
  'Open MONDO term': 'Abrir no MONDO',
  'Local text': 'Texto local',
  'Open HPO term': 'Abrir ficha HPO',
  'Display name': 'Nome no heredograma',
  'Changes the label in this pedigree, not the diagnosis code.': 'Altera o nome em todo este heredograma, sem trocar o código do diagnóstico.',
  'Restore ontology name': 'Restaurar nome da ontologia',
  // CanRisk export (longer fragments first: messages are translated piece by piece)
  'CanRisk export options:': 'Opções da exportação CanRisk:', 'Calculate risk for ': 'Calcular o risco para ',
  'Names are replaced by generation identifiers (I-1, II-3) and dates by age and year of birth, because the file is uploaded to canrisk.org.': 'Os nomes são substituídos pelos identificadores de geração (I-1, II-3) e as datas por idade e ano de nascimento, porque o arquivo é enviado ao canrisk.org.',
  'CanRisk export failed: ': 'Falha na exportação CanRisk: ', 'CanRisk file created with the following notes:': 'Arquivo CanRisk criado com as seguintes observações:',
  'Before exporting to CanRisk, check these items:': 'Antes de exportar para o CanRisk, confira estes itens:',
  'Ready for CanRisk export': 'Pronto para exportação CanRisk',
  'The selected target person cannot be exported (unknown sex, pregnancy, or group of people).': 'A pessoa selecionada para o cálculo não pode ser exportada (sexo desconhecido, gestação ou grupo de pessoas).',
  'Add current age / birth date for the target person': 'Informe a idade atual / data de nascimento da pessoa-alvo',
  'Add age at diagnosis for breast, ovarian, prostate or pancreatic cancer': 'Informe a idade ao diagnóstico para câncer de mama, ovário, próstata ou pâncreas',
  'Add breast tumor receptors (ER, PR, HER2) in Clinical details': 'Informe os receptores do tumor de mama (ER, PR, HER2) em Detalhes clínicos',
  'Add birth date / age (or age at death) for relatives': 'Informe a data de nascimento / idade (ou idade no óbito) dos familiares',
  'Assign sex (M/F) or these individuals will be omitted': 'Defina o sexo (M/F) ou estas pessoas serão omitidas',
  'The selected person will export as Ashkn=0. Review Ashkenazi Jewish ancestry recorded in biological ancestors': 'A pessoa selecionada será exportada com Ashkn=0. Confira a ancestralidade judaica asquenaze registrada em ascendentes biológicos',
  'Ashkenazi Jewish ancestry is not recorded for the selected person. The export will use Ashkn=0.': 'Sem registro de ancestralidade judaica asquenaze na pessoa selecionada. A exportação usará Ashkn=0.',
  'Consider recording genetic test results (BRCA1/2, PALB2, ATM, CHEK2, etc.) before exporting.': 'Considere registrar os resultados dos testes genéticos (BRCA1/2, PALB2, ATM, CHEK2 etc.) antes de exportar.',
  'Lifestyle and reproductive risk factors (menarche, BMI, mammographic density, PRS) can be completed after upload on canrisk.org.': 'Fatores de risco de estilo de vida e reprodutivos (menarca, IMC, densidade mamária, PRS) podem ser completados após o envio no canrisk.org.',
  'The person chosen for the risk calculation cannot be exported (unknown sex, pregnancy or group).': 'A pessoa escolhida para o cálculo de risco não pode ser exportada (sexo desconhecido, gestação ou grupo).',
  ' unrecorded parent(s) added as "dummy" (CanRisk needs both parents or none).': ' genitor(es) não registrado(s) adicionado(s) como "dummy" (o CanRisk exige os dois pais ou nenhum).',
  ': not one of the cancers used by CanRisk (breast, ovarian, prostate, pancreatic); not exported.': ': não é um dos cânceres usados pelo CanRisk (mama, ovário, próstata, pâncreas); não exportado.',
  'adopted, exported without parents (not a blood relative).': 'adotado(a), exportado(a) sem pais (não é parente consanguíneo).',
  ': same-sex parents; ': ': pais do mesmo sexo; ', ' was left out as a parent (CanRisk needs a biological father and mother).': ' foi deixado(a) de fora como genitor(a) (o CanRisk exige pai e mãe biológicos).',
  'sex unknown, left out (CanRisk needs M or F).': 'sexo desconhecido, deixado(a) de fora (o CanRisk exige M ou F).',
  'sex unknown, exported as ': 'sexo desconhecido, exportado(a) como ',
  ' does not match the sex and was not counted.': ' não corresponde ao sexo e não foi considerado.',
  ' is in situ and was not counted.': ' é in situ e não foi considerado.',
  'age at diagnosis of ': 'idade ao diagnóstico de ', ' is above the age ': ' é maior que a idade ',
  'termination of pregnancy': 'interrupção da gestação', 'group of people': 'grupo de pessoas',
  'stillbirth': 'natimorto', 'pregnancy': 'gestação', 'left out.': 'deixado(a) de fora.',
  // Ancestry (values are stored in English; these are only the displayed names)
  'Ancestry': 'Ancestralidade', 'Ancestry:': 'Ancestralidade:', 'Add ancestry…': 'Adicionar ancestralidade…',
  'Add another ancestry…': 'Adicionar outra ancestralidade…', 'Other (type)…': 'Outra (digitar)…',
  'Type and press Enter': 'Digite e pressione Enter',
  'From ancestors:': 'Dos ancestrais:',
  'Import all': 'Importar tudo',
  'From father': 'Do pai',
  'From mother': 'Da mãe',
  'From both parents': 'De ambos os pais',
  'From parent': 'De um dos pais',
  'From paternal grandparent': 'De avô/avó paterno(a)',
  'From maternal grandparent': 'De avô/avó materno(a)',
  'From paternal and maternal grandparents': 'Dos avós paternos e maternos',
  'From grandparent': 'De avô/avó',
  'From paternal ancestor': 'De ancestral paterno',
  'From maternal ancestor': 'De ancestral materno',
  'From paternal and maternal ancestors': 'De ancestrais paternos e maternos',
  'From ancestor': 'De ancestral',
  'Display the recorded ancestry (e.g. Ashkenazi Jewish, East Asian) under each person.': 'Exibe a ancestralidade registrada (ex.: judaica asquenaze, leste-asiática) abaixo de cada pessoa.',
  'African / African American': 'Africana / afro-americana', 'Admixed American / Latino': 'Latino-americana (miscigenada)',
  'Amish': 'Amish', 'Ashkenazi Jewish': 'Judaica asquenaze', 'Southeast Asian': 'Sudeste-asiática', 'East Asian': 'Leste-asiática',
  'European (non-Finnish)': 'Europeia (não finlandesa)', 'Finnish': 'Finlandesa', 'French Canadian': 'Franco-canadense',
  'Indigenous American': 'Indígena das Américas', 'Middle Eastern': 'Oriente Médio', 'North African': 'Norte-africana',
  'Pacific Islander': 'Ilhas do Pacífico', 'Sephardic or Mizrahi Jewish': 'Judaica sefardita ou mizrahi', 'South Asian': 'Sul-asiática',
  // Ashkenazi, age at death, test type, contralateral cancer
  'Ashkenazi Jewish ancestry': 'Ascendência judaica asquenaze', 'Age at death': 'Idade no óbito', 'e.g. 72': 'ex.: 72',
  'Test type': 'Tipo de teste', 'Panel / full gene (mutation search)': 'Painel / gene completo (busca de mutação)',
  'Targeted (known familial variant)': 'Dirigido (variante familiar conhecida)',
  'Age at contralateral diagnosis': 'Idade ao diagnóstico contralateral',
  // Genetic tests and diagnosis details
  'Genetic tests and diagnosis details': 'Testes genéticos e detalhes do diagnóstico',
  'Genetic test results': 'Resultados de testes genéticos', 'Add test result': 'Adicionar resultado de teste',
  'From text': 'Do texto', 'Extract': 'Extrair',
  'Variant from a relative…': 'Variante de um familiar…',
  'Add a variant already recorded for a relative, to record this person\'s result for it': 'Adicionar uma variante já registrada em um familiar, para registrar o resultado desta pessoa',
  'result for this person:': 'resultado desta pessoa:', 'Not a carrier': 'Não portador',
  'Paste the result as written in the report or medical record: gene, variant, zygosity and classification are filled in': 'Cole o resultado como está no laudo ou no prontuário: gene, variante, zigosidade e classificação são preenchidos',
  'e.g. BRCA2 NM_000059.4:c.5946del p.(Ser1982Argfs*22), heterozygous, pathogenic. Fleury, 12/03/2023': 'ex.: BRCA2 NM_000059.4:c.5946del p.(Ser1982Argfs*22), heterozigose, patogênica. Fleury, 12/03/2023',
  'No gene or variant recognised. Check the text (e.g. BRCA1 c.68_69del).': 'Nenhum gene ou variante reconhecido. Confira o texto (ex.: BRCA1 c.68_69del).',
  '1 result filled in': '1 resultado preenchido', 'results filled in': 'resultados preenchidos',
  'add the missing gene and check the fields before saving.': 'adicione o gene que falta e confira os campos antes de salvar.',
  'check the fields before saving.': 'confira os campos antes de salvar.',
  'No test results recorded.': 'Nenhum resultado de teste registrado.', 'Diagnosis details': 'Detalhes do diagnóstico',
  'No disorders recorded. Add them under Disorders in the properties menu.': 'Nenhuma condição registrada. Adicione-as em Condições no menu de propriedades.',
  'Save': 'Salvar', 'Gene': 'Gene', 'Result': 'Resultado', 'Variant (HGVS c.)': 'Variante (HGVS c.)',
  'Protein (HGVS p.)': 'Proteína (HGVS p.)', 'Zygosity': 'Zigosidade', 'Laboratory': 'Laboratório',
  'Report date': 'Data do laudo', 'Comment': 'Comentário', 'Remove': 'Remover',
  'e.g. BRCA1': 'ex.: BRCA1', 'e.g. c.68_69del': 'ex.: c.68_69del', 'e.g. p.Glu23fs': 'ex.: p.Glu23fs', 'YYYY-MM-DD': 'AAAA-MM-DD',
  'Pathogenic': 'Patogênica', 'Likely pathogenic': 'Provavelmente patogênica',
  'Positive (class not specified)': 'Positivo (classe não informada)', 'Uncertain significance (VUS)': 'Significado incerto (VUS)',
  'Likely benign': 'Provavelmente benigna', 'Benign': 'Benigna', 'Negative (no variant found)': 'Negativo (nenhuma variante encontrada)',
  'Genetic variant': 'Variante genética',
  'Look up variant classification in ClinVar / MyVariant.info': 'Consultar classificação da variante no ClinVar / MyVariant.info',
  'Looking up ClinVar & MyVariant.info…': 'Consultando ClinVar e MyVariant.info…',
  'Could not reach ClinVar / MyVariant.info. Check your internet connection or use the links below.': 'Não foi possível consultar ClinVar / MyVariant.info. Verifique sua conexão ou use os links abaixo.',
  'Variant not found in ClinVar. Check the HGVS notation (e.g. c.68_69del) or search directly below.': 'Variante não encontrada no ClinVar. Confira a notação HGVS (ex.: c.68_69del) ou pesquise diretamente abaixo.',
  'Unclassified': 'Sem classificação', 'Evaluated': 'Avaliada em', 'Recorded:': 'Registrado:',
  'Protein / effect': 'Proteína / efeito', 'Position / dbSNP': 'Posição / dbSNP',
  'gnomAD AF': 'Frequência gnomAD', 'In silico': 'Preditores in silico',
  'Conditions': 'Condições', 'Apply ClinVar data to test': 'Aplicar dados do ClinVar ao teste',
  'Show under each person': 'Mostrar abaixo de cada pessoa', 'Chart': 'Heredograma', 'Diagnoses': 'Diagnósticos',
  'Cancers': 'Cânceres',
  'Hide': 'Ocultar',
  'All diagnoses': 'Todos os diagnósticos',
  'Cancers only': 'Apenas cânceres',
  'Choose which diagnoses colour the symbols and appear in the legend.': 'Escolha quais diagnósticos colorem os símbolos e aparecem na legenda.',
  'Phenotypes (HPO)': 'Fenótipos (HPO)', 'Genetic tests': 'Testes genéticos', 'Comments': 'Comentários',
  'Candidate genes (old files)': 'Genes candidatos (arquivos antigos)', 'Category symbols': 'Símbolos de categoria',
  'Colour by disorder': 'Colorir por condição',
  'Fill the symbol of affected people with the disorder colour, and show the disorders legend.': 'Preenche o símbolo das pessoas afetadas com a cor da condição e mostra a legenda de condições.',
  'Group cancers in legend': 'Agrupar cânceres na legenda',
  'Show cancer conditions in a separate "Cancers" section in the legend (and in SVG/PNG/PDF exports).': 'Exibir condições oncológicas em uma seção separada "Cânceres" na legenda (e nas exportações SVG/PNG/PDF).',
  'Colour by gene': 'Colorir por gene', 'Numbering (I-1, II-3)': 'Numeração (I-1, II-3)',
  "Choose how much of each individual's name to display on the pedigree chart.": 'Escolha quanto do nome de cada pessoa exibir no heredograma.',
  'Colour Individuals by Gene': 'Colorir pessoas por gene',
  'Fill the symbol of people with a positive test (and candidate genes from older files) with the gene colour, and show the gene legend.': 'Preenche o símbolo de quem tem teste positivo (e genes candidatos de arquivos antigos) com a cor do gene e mostra a legenda de genes.',
  'Candidate genes (older files):': 'Genes candidatos (arquivos antigos):',
  'Older versions stored genes without a result. Convert them to test results to record the result, variant and laboratory.': 'Versões anteriores guardavam genes sem resultado. Converta-os em resultados de teste para registrar o resultado, a variante e o laboratório.',
  'Convert to test results': 'Converter em resultados de teste', 'Search gene, e.g. BRCA1': 'Buscar gene, ex.: BRCA1',
  'in this pedigree': 'neste heredograma', 'Candidate Genes (older files)': 'Genes candidatos (arquivos antigos)',
  'Display candidate genes recorded by earlier versions, before structured test results.': 'Exibe genes candidatos registrados por versões anteriores, antes dos resultados de teste estruturados.',
  'Unknown / pending': 'Desconhecido / pendente', 'Declined testing': 'Recusou o teste', 'declined': 'recusou', 'Heterozygous': 'Heterozigoto', 'Homozygous': 'Homozigoto',
  'Hemizygous': 'Hemizigoto', 'Compound heterozygous': 'Heterozigoto composto', 'cancer': 'câncer',
  'Basis of diagnosis': 'Base do diagnóstico', 'e.g. Clinical Diagnosis': 'ex.: Clinical Diagnosis',
  'Age at diagnosis': 'Idade ao diagnóstico', 'e.g. 45': 'ex.: 45', 'e.g. 51': 'ex.: 51',
  'Breast (laterality)': 'Mama (lateralidade)', 'Histology': 'Histologia', 'Grade': 'Grau', 'Stage': 'Estadiamento',
  'Laterality': 'Lateralidade', 'New field, e.g. Ki-67': 'Novo campo, ex.: Ki-67', 'Add field': 'Adicionar campo',
  'Left': 'Esquerda', 'Right': 'Direita', 'Bilateral': 'Bilateral', 'Positive test': 'Positivo', 'Negative test': 'Negativo',
  'Equivocal': 'Equívoco', 'Not done': 'Não realizado', 'Edit…': 'Editar…', 'None recorded': 'Nenhum registro',
  'Genetic Test Results': 'Resultados de testes genéticos',
  'Display each test result (e.g. BRCA1 c.68_69del P, MSH2 −) on tested individuals.': 'Exibe cada resultado de teste (ex.: BRCA1 c.68_69del P, MSH2 −) nas pessoas testadas.',
  'Summarize normal/negative tests': 'Resumir testes normais/negativos',
  'Combine multiple normal or negative results into one line. Full results remain in the clinical test editor.': 'Agrupa resultados normais ou negativos em uma linha. Os resultados completos ficam no editor de testes clínicos.',
  'normal/negative tests': 'normais/negativos',
  // Keyboard shortcuts
  'Shortcuts': 'Atalhos', 'Keyboard shortcuts': 'Atalhos de teclado', 'Tools': 'Ferramentas',
  'Person (under the mouse, or the proband)': 'Pessoa (sob o mouse, ou o probando)',
  'Add parents': 'Adicionar pais', 'Add a sibling': 'Adicionar irmão(ã)', 'Add a child': 'Adicionar filho(a)',
  'Add a partner (with a child)': 'Adicionar parceiro(a) (com um filho)',
  'Set sex: male / female / unknown': 'Definir sexo: masculino / feminino / desconhecido',
  'Toggle deceased': 'Alternar falecido', 'Open properties': 'Abrir propriedades', 'Remove person': 'Remover pessoa',
  'Close menu or dialog': 'Fechar menu ou diálogo', 'View': 'Visualização', 'Zoom in / out': 'Aumentar / diminuir zoom',
  'Center on the proband': 'Centralizar no probando', 'Pan (Shift: faster)': 'Mover a tela (Shift: mais rápido)',
  'Shortcuts are paused while you type in a field or a dialog is open.': 'Os atalhos ficam pausados enquanto você digita em um campo ou há um diálogo aberto.',
  'This shortcut works on a single person.': 'Este atalho funciona com uma pessoa individual.',
  'Already has both parents:': 'Já tem os dois pais:', 'Added parents of': 'Pais adicionados para',
  'Added a sibling of': 'Irmão(ã) adicionado(a) para', 'Added a child of': 'Filho(a) adicionado(a) para',
  'Added a partner of': 'Parceiro(a) adicionado(a) para',
  'A pregnancy cannot have children.': 'Uma gestação não pode ter filhos.',
  'A pregnancy cannot have a partner.': 'Uma gestação não pode ter parceiro(a).',
  'Marked as childless or infertile:': 'Marcado(a) como sem filhos ou infértil:',
  'Sex not allowed: a partner already has this sex.': 'Sexo não permitido: um(a) parceiro(a) já tem esse sexo.',
  'Change this life status in the properties menu.': 'Altere esse status vital no menu de propriedades.',
  'The proband cannot be removed.': 'O probando não pode ser removido.', 'Removed': 'Removido(a)',
  'the proband': 'o probando', 'male': 'masculino', 'female': 'feminino', 'unknown': 'desconhecido',
  'deceased': 'falecido', 'alive': 'vivo',
  // Start screen, draft restore and what's new
  "What's new": 'Novidades', 'Welcome to Open Pedigree X': 'Bem-vindo ao Open Pedigree X',
  'Draw and edit pedigrees in the browser. Nothing leaves your computer unless you export it.': 'Desenhe e edite heredogramas no navegador. Nada sai do seu computador, a menos que você exporte.',
  'Start from a template': 'Começar de um modelo', 'Common family structures to build on.': 'Estruturas familiares comuns para começar.',
  'Import a file': 'Importar arquivo', 'Progeny/Invitae XML, PED, GEDCOM, BOADICEA or a PDF saved here.': 'XML do Progeny/Invitae, PED, GEDCOM, BOADICEA ou um PDF salvo aqui.',
  'Generate from clinical notes': 'Gerar a partir de notas clínicas', 'Copy the instructions to an AI, paste the XML it returns.': 'Copie as instruções para uma IA e cole o XML que ela devolver.',
  'Tip: press ? at any time to see the keyboard shortcuts.': 'Dica: tecle ? a qualquer momento para ver os atalhos de teclado.',
  'Start with a blank trio': 'Começar com um trio em branco', 'Continue where you left off?': 'Continuar de onde parou?',
  'Your last pedigree was saved in this browser.': 'Seu último heredograma ficou salvo neste navegador.',
  'Untitled pedigree': 'Heredograma sem título', 'edited': 'editado', 'Start a new one': 'Começar um novo',
  'just now': 'agora há pouco', '{n} min ago': 'há {n} min', '{n} h ago': 'há {n} h', '1 day ago': 'há 1 dia', '{n} days ago': 'há {n} dias',
  'Hide and show branches': 'Ocultar e exibir ramos',
  'Collapse distant or secondary family branches to focus on core relatives, with counter badge (+N) and one-click expand all.': 'Recolha ramos distantes ou secundários da família para focar nos parentes principais, com etiqueta de contagem (+N) e expansão com um clique.',
  'Consultand indicator (C)': 'Indicador de consulente (C)',
  'Designate the consultand (person seeking genetic counselling) with a dedicated arrow, distinct from the affected proband (P).': 'Indique o consulente (pessoa que busca aconselhamento genético) com uma seta dedicada, distinta do probando afetado (P).',
  'Unknown twin zygosity (?)': 'Zigosidade de gêmeos desconhecida (?)',
  'Bennett et al. nomenclature symbol for twins of unknown zygosity.': 'Símbolo da nomenclatura de Bennett et al. para gêmeos de zigosidade desconhecida.',
  'High-performance rendering': 'Renderização de alto desempenho',
  'Cached text metrics and smart node preservation make large pedigrees up to 5× faster to edit, undo, and redo.': 'Métricas de texto em cache e preservação inteligente de nós tornam heredogramas grandes até 5× mais rápidos para editar, desfazer e refazer.',
  'Pixel-perfect PDF & image export': 'Exportação de PDF e imagem pixel-perfect',
  'Transform-aware bounding box framed tightly to visible relatives without blank whitespace, badge artifacts, or cropped nodes.': 'Caixa delimitadora ajustada estritamente aos parentes visíveis, sem grandes espaços em branco, artefatos de etiquetas ou nós cortados.',
  'Compact person menu': 'Menu da pessoa compacto',
  'Space-optimized person editor with conditional sections for sex assigned at birth and reproductive history.': 'Editor de pessoa com espaço otimizado e seções condicionais para sexo atribuído ao nascer e histórico reprodutivo.',
  'Assisted reproduction (D / S)': 'Reprodução assistida (D / S)',
  'Gamete donors (D) and surrogates (S) with an interactive linking handle, plus biological vs. gestational kinship in cascade testing and summaries.': 'Doadores de gametas (D) e gestantes de substituição (S) com alça de conexão interativa, além de parentesco biológico vs. gestacional no teste em cascata e nos resumos.',
  'Bennett 2008 / 2022 nomenclature': 'Nomenclatura de Bennett 2008 / 2022',
  'Sex assigned at birth (AMAB, AFAB, UAAB) distinct from gender, childless/infertility reason, consanguineous degree label and unknown family history (?).': 'Sexo designado ao nascer (AMAB, AFAB, UAAB) distinto do gênero, motivo de infertilidade/sem filhos, grau de consanguinidade e história familiar desconhecida (?).',
  'Cascade testing saved in XML & PDF': 'Teste em cascata salvo no XML e PDF',
  'Cascade testing settings and selected relatives are saved inside Invitae/Progeny XML and PDF files.': 'Os parâmetros do teste em cascata e os parentes selecionados são salvos nos arquivos XML do Invitae/Progeny e PDF.',
  'Custom condition colors in XML': 'Cores personalizadas das condições no XML',
  'Condition colors chosen in the legend (#RRGGBB) are saved and restored when importing XML or PDF.': 'As cores das condições escolhidas na legenda (#RRGGBB) são salvas e restauradas ao importar XML ou PDF.',
  'External identifier privacy & display': 'Privacidade e exibição do identificador externo',
  'Show or hide external identifiers under Label Display Options, and automatically strip them when exporting without personal information.': 'Mostre ou oculte identificadores externos nas Opções de Exibição de Rótulos e remova-os automaticamente ao exportar sem informações pessoais.',
  'Manual twin linking & layout': 'Vinculação manual de gêmeos e layout',
  'Link existing siblings as twins from the node menu, and keep single-parent and donor symbols compact.': 'Vincule irmãos existentes como gêmeos pelo menu da pessoa e mantenha símbolos de genitor único e doador compactos.',
  'Filter by condition, test result, age, ancestry or relationship and see them highlighted on the chart.': 'Filtre por condição, resultado de teste, idade, ancestralidade ou parentesco e veja o destaque no heredograma.',
  'Cleaner cascade testing': 'Teste em cascata mais enxuto',
  'Text for the medical record in English or Portuguese, one line per relative (shortcut Y).': 'Texto para o prontuário em português ou inglês, uma linha por parente (atalho Y).',
  'Which mode of inheritance fits': 'Qual padrão de herança se ajusta',
  'Cascade models per condition': 'Modelos de cascata por condição',
  'Penetrance curves, sporadic cases and settings for each condition; save a model and reuse it in other families.': 'Curvas de penetrância, casos esporádicos e parâmetros por condição; salve um modelo e use-o em outras famílias.',
  "Inbreeding coefficient (Wright's F)": 'Coeficiente de endogamia (F de Wright)',
  'Shown above consanguineous couples, in their menu and in cascade testing.': 'Mostrado acima dos casais consanguíneos, no menu do casal e no teste em cascata.',
  'PNG and copy as image': 'PNG e copiar como imagem',
  'High-resolution PNG (150 to 600 DPI) and Tools → Copy as image, ready to paste into a report.': 'PNG em alta resolução (150 a 600 DPI) e Ferramentas → Copiar como imagem, pronto para colar num relatório.',
  'Easier editing': 'Edição mais fácil',
  'Conditions, phenotypes and genes as chips; generations move apart when the text under a person grows.': 'Condições, fenótipos e genes como etiquetas; as gerações se afastam quando o texto embaixo de uma pessoa cresce.',
  'Condition names and colours': 'Nomes e cores das condições',
  'Click a condition in the legend to rename it or pick its colour; colours match Invitae.': 'Clique em uma condição na legenda para renomeá-la ou escolher a cor; as cores seguem as do Invitae.',
  'Black-and-white PDF': 'PDF em preto e branco',
  'Fill patterns tell conditions apart without colour; margins and a footer that the chart never covers.': 'Padrões de preenchimento distinguem as condições sem cor; margens e rodapé que o heredograma não cobre.',
  'Adoption and same-sex couples': 'Adoção e casais do mesmo sexo',
  'Adopted in or placed for adoption (NSGC symbols), and partners of the same sex.': 'Adotado pela família ou dado em adoção (símbolos da NSGC), e parceiros do mesmo sexo.',
  'Clearer cascade model': 'Modelo do teste em cascata mais claro',
  'One age-at-onset field (age range or penetrance curve) and conditions chosen as chips.': 'Um só campo de idade de início (faixa de idade ou curva de penetrância) e condições escolhidas como etiquetas.',
  'Pedigrees from drawings': 'Heredogramas a partir de desenhos',
  'AI instructions for photos and scans of hand-drawn pedigrees, with a check list of parents.': 'Instruções para IA ler fotos e digitalizações de heredogramas desenhados à mão, com lista de conferência dos pais.',
  'Room for long notes': 'Espaço para anotações longas',
  'Generations move apart when the text under a person grows.': 'As gerações se afastam quando o texto embaixo de uma pessoa cresce.',
  'Explanations behind (?) buttons, a one-line model summary and a shorter table.': 'Explicações nos botões (?), resumo do modelo em uma linha e tabela mais curta.',
  'Title, header and notes on the chart': 'Título, cabeçalho e notas no heredograma',
  'Family, date and author on screen and in the PDF; free-text notes on the drawing.': 'Família, data e autor na tela e no PDF; notas de texto livre no desenho.',
  'Ancestry for every person': 'Ancestralidade de cada pessoa',
  'gnomAD groups, founder populations or free text; kept in Progeny XML and used by CanRisk.': 'Grupos do gnomAD, populações fundadoras ou texto livre; mantida no XML do Progeny e usada pelo CanRisk.',
  'Better pedigrees from AI': 'Heredogramas melhores a partir da IA',
  'Clinical notes turned into XML with ages, names and comments in the right fields.': 'Notas clínicas convertidas em XML com idades, nomes e comentários nos campos certos.',
  'Draft saved in this browser': 'Rascunho salvo neste navegador', 'A reload or a closed tab no longer loses your work.': 'Recarregar a página ou fechar a aba não perde mais o trabalho.',
  // HPO checklist by diagnosis
  'HPO checklist': 'Checklist de HPO',
  'HPO checklist (under the mouse, or the proband)': 'Checklist de HPO (pessoa sob o mouse ou probando)',
  'Review findings for a diagnosis without assigning it to this person. The list does not confirm or rule out a diagnosis.': 'Revise achados associados a um diagnóstico sem atribuí-lo a esta pessoa. A lista não confirma nem exclui um diagnóstico.',
  'Person to review': 'Pessoa a avaliar',
  'Reference diagnosis (MONDO)': 'Diagnóstico de referência (MONDO)',
  'Load HPO checklist': 'Carregar checklist de HPO',
  'Only the public MONDO code is sent to Monarch. No person or pedigree data are sent.': 'Só o código público MONDO é enviado ao Monarch. Nenhum dado da pessoa ou do heredograma é enviado.',
  'Filter by HPO name or code': 'Filtrar por nome ou código HPO',
  'Apply findings': 'Aplicar achados',
  'Discard unapplied checklist changes?': 'Descartar as alterações não aplicadas no checklist?',
  'No matching HPO terms.': 'Nenhum termo HPO encontrado no filtro.',
  'Not assessed': 'Não avaliado',
  'Present': 'Presente',
  'Absent (assessed)': 'Ausente (avaliado)',
  'Conflicting records': 'Registros conflitantes',
  'Loading HPO annotations from Monarch…': 'Carregando anotações HPO do Monarch…',
  'Could not load HPO annotations. Try again later.': 'Não foi possível carregar as anotações HPO. Tente novamente mais tarde.',
  'HPO terms from Monarch (direct annotations)': 'termos HPO do Monarch (anotações diretas)',
  'No direct HPO annotations for this MONDO code in Monarch.': 'O Monarch não tem anotações HPO diretas para este código MONDO.',
  'The list is partial.': 'A lista está incompleta.',
  'The pedigree changed. Reopen this checklist before applying findings.': 'O heredograma mudou. Reabra o checklist antes de aplicar os achados.',
  'Record a diagnosis with a MONDO code in the pedigree to use this checklist.': 'Registre um diagnóstico com código MONDO no heredograma para usar este checklist.',

  // Fit of the modes of inheritance (cascade testing)
  'Fit of the modes of inheritance': 'Compatibilidade dos padrões de herança',
  'The recorded phenotypes are incompatible with all tested modes of inheritance.': 'Os fenótipos registrados são incompatíveis com todos os modos de herança testados.',
  'Record affected and unaffected relatives to compare the modes.': 'Registre parentes afetados e não afetados para comparar os padrões.',
  'incompatible with the pedigree': 'incompatível com o heredograma',
  'women': 'mulheres',
  'De novo 1/3 does not fit: affected men have children': 'De novo 1/3 não se aplica: homens afetados têm filhos', 'Use 5%': 'Usar 5%',
  'Affected men have children in this family: the de novo proportion of 1/3 (Haldane) applies only when affected men do not reproduce, and it rules out daughters inheriting from their affected father. Lower it in the model (for example to 5%).': 'Nesta família há homens afetados com filhos: a proporção de novo de 1/3 (Haldane) vale só quando homens afetados não se reproduzem e impede que filhas herdem do pai afetado. Reduza-a no modelo (por exemplo, para 5%).',
  // Cascade model: relative compatibility, ascertainment, phenocopy, curves, mutation ratio
  'Relative compatibility of the modes of inheritance': 'Compatibilidade relativa dos padrões de herança',
  "Ascertainment correction (recommended): the family came to attention through the affected index, so the index's phenotype only rules out settings in which it is impossible (for example no affected women), instead of favoring settings with high penetrance.": 'Correção de averiguação (recomendada): a família chegou ao serviço pelo caso índice afetado, então o fenótipo do índice só exclui os parâmetros em que ele seria impossível (por exemplo, nenhuma mulher afetada), em vez de favorecer os de penetrância alta.',
  'Correct for ascertainment through the index': 'Corrigir para averiguação pelo caso índice',
  'Differences may be substantial; verify independently before clinical use.': 'As diferenças podem ser substanciais; verifique independentemente antes do uso clínico.',
  'Approximate result': 'Resultado aproximado', 'consanguinity loop': 'laço de consanguinidade', 'search limit reached': 'limite de busca atingido',
  'With consanguinity loops, a relative whose two parents may both carry the variant is computed treating the parents as independent, which is an approximation. Very large or deep pedigrees are also searched only up to 10 generations and 512 lines of origin. Check important results with dedicated linkage software.': 'Com laços de consanguinidade, um parente cujos dois genitores podem portar a variante é calculado tratando os genitores como independentes, o que é uma aproximação. Heredogramas muito grandes ou profundos também são percorridos só até 10 gerações e 512 linhas de origem. Confira resultados importantes com software específico de ligação.',
  'Hold Ctrl (Cmd on a Mac) to choose several conditions caused by the same variant, for example breast and ovarian cancer: a relative with any of them counts as affected.': 'Segure Ctrl (Cmd no Mac) para escolher várias condições causadas pela mesma variante, por exemplo câncer de mama e de ovário: um parente com qualquer uma delas conta como afetado.',
  'e.g. 30:3 40:10 50:25 70:55': 'ex.: 30:3 40:10 50:25 70:55',
  'Penetrance by age (optional)': 'Penetrância por idade (opcional)',
  'Age range': 'Faixa de idade', 'Penetrance curve': 'Curva de penetrância', 'curve': 'curva',
  'From the penetrance curve': 'Vem da curva de penetrância', 'The penetrance curve is used instead': 'A curva de penetrância é usada no lugar',
  'Age range: carriers who become affected show signs between these ages, evenly spread (0 to 0 means at birth, congenital). Both affected and unaffected relatives are evaluated at their recorded age; affected relatives of unknown age use lifetime penetrance.': 'Faixa de idade: os portadores que adoecem apresentam sinais entre essas idades, distribuídos por igual (0 a 0 significa ao nascer, congênito). Parentes afetados e não afetados são avaliados na idade registrada; afetados sem idade conhecida usam a penetrância ao longo da vida.',
  'Penetrance curve: the cumulative chance of being affected at several ages, as age:% pairs from a published curve (for example 30:3 40:10 50:25 70:55). Its last value is the lifetime penetrance, so the penetrance field follows it.': 'Curva de penetrância: a chance acumulada de estar afetado em várias idades, em pares idade:% de uma curva publicada (por exemplo 30:3 40:10 50:25 70:55). O último valor é a penetrância ao longo da vida, e o campo de penetrância passa a segui-lo.',
  'With a penetrance curve, its last value is the penetrance and the onset ages are not used.': 'Com uma curva de penetrância, o último valor dela é a penetrância e as idades de início não são usadas.',
  'Cumulative penetrance at several ages, as age:% pairs (for example 30:3 40:10 50:25 70:55 from a published curve). When filled in, it replaces the age range above to judge how informative an unaffected relative is. The lifetime penetrance is the field above.': 'Penetrância cumulativa em várias idades, em pares idade:% (por exemplo 30:3 40:10 50:25 70:55, de uma curva publicada). Quando preenchida, substitui a faixa de idade acima para avaliar quanto um parente não afetado informa. A penetrância ao longo da vida é o campo acima.',
  'Sporadic cases (% of non-carriers affected)': 'Casos esporádicos (% dos não portadores afetados)',
  'Chance that a relative without the familial variant has the condition anyway (phenocopy). This is a user-supplied, age-independent background probability, not an age-specific population incidence. Review the assumption for common conditions, or turn off phenotype evidence.': 'Chance de um parente sem a variante familiar ter a condição mesmo assim (fenocópia). É uma probabilidade de base definida pelo usuário, independente da idade, e não uma incidência populacional específica por idade. Revise essa premissa em condições comuns ou desligue a evidência fenotípica.',
  'Mutation rate, male / female': 'Taxa de mutação, masculina / feminina',
  'Settings per condition': 'Parâmetros por condição', 'conditions': 'condições',
  // Model files (export / import the settings of a disease)
  'Export model': 'Exportar modelo', 'Import model': 'Importar modelo',
  'Save these settings in a file to use them in other families with the same disease': 'Salvar estes parâmetros num arquivo para usá-los em outras famílias com a mesma doença',
  'Apply the settings saved in a model file': 'Aplicar os parâmetros salvos num arquivo de modelo',
  'Name of the model:': 'Nome do modelo:',
  'Source of the values or notes (optional):': 'Fonte dos valores ou notas (opcional):',
  'This file is not a valid model:': 'Este arquivo não é um modelo válido:',
  'These conditions of the model are not in this pedigree:': 'Estas condições do modelo não estão neste heredograma:',
  'The other settings were loaded. Check the conditions used for phenotypes.': 'Os demais parâmetros foram carregados. Confira as condições usadas para os fenótipos.',
  'Penetrance (%)': 'Penetrância (%)', 'Onset from': 'Início de', 'Onset to': 'Início até', 'Sporadic cases (%)': 'Casos esporádicos (%)',
  'Each condition has its own penetrance, age at onset (or penetrance curve) and rate of sporadic cases, and the conditions count independently. Empty cells use the general values.': 'Cada condição tem sua penetrância, idade de início (ou curva de penetrância) e taxa de casos esporádicos, e as condições contam de forma independente. Células vazias usam os valores gerais.',
  'X-linked: how many times more often new variants arise in male than in female germ cells. 1 assumes equal rates (classical Haldane result, 2/3 for the mother of an isolated case). Higher values fit conditions such as hemophilia A, where most mothers of isolated cases are carriers.': 'Ligada ao X: quantas vezes mais variantes novas surgem nas células germinativas masculinas do que nas femininas. 1 supõe taxas iguais (resultado clássico de Haldane, 2/3 para a mãe de um caso isolado). Valores maiores se aplicam a condições como a hemofilia A, em que a maioria das mães de casos isolados é portadora.',
  // Wright's inbreeding coefficient
  "Inbreeding coefficient of the children (Wright's F)": 'Coeficiente de endogamia dos filhos (F de Wright)',
  'Coefficient of relationship of the couple:': 'Coeficiente de parentesco do casal:',
  'Not calculated: the common ancestors are not in the pedigree.': 'Não calculado: os ancestrais comuns não estão no heredograma.',
  'Inbreeding coefficient (F)': 'Coeficiente de endogamia (F)',
  'F is the probability of two gene copies at a locus being identical by descent, not the risk of disease.': 'F é a probabilidade de duas cópias de um gene serem idênticas por descendência em um locus, não o risco de doença.',
  "Write Wright's inbreeding coefficient of the children (e.g. F = 1/16 for first cousins) above the line of each consanguineous couple.": 'Mostra o coeficiente de endogamia de Wright dos filhos (ex.: F = 1/16 para primos de primeiro grau) acima da linha de cada casal consanguíneo.',
  'inbreeding coefficient of the index (parents related)': 'coeficiente de endogamia do caso índice (pais aparentados)',
  "Inbreeding coefficient of the index (Wright's F)": 'Coeficiente de endogamia do caso índice (F de Wright)',
  // Split or merge pedigrees
  'Split or merge pedigrees': 'Dividir ou unir heredogramas', 'Merge another pedigree': 'Unir outro heredograma',
  'Split this pedigree': 'Dividir este heredograma', 'proband': 'probando', 'Partner': 'Parceiro(a)', 'Merge': 'Unir',
  'Type name or ID to search...': 'Digite o nome ou identificador (ex.: II-3)…', 'Show all': 'Mostrar todos',
  'No matching person': 'Nenhuma pessoa encontrada',
  'Select a file': 'Selecionar arquivo', 'Read pedigree': 'Ler heredograma', 'Around': 'A partir de',
  'Add a pedigree drawn separately (e.g. the other side of the family) to this one. Both must share a person, or you can make a couple of one person from each.': 'Adicione a este um heredograma desenhado separadamente (ex.: o outro lado da família). Os dois precisam ter uma pessoa em comum, ou você pode formar um casal com uma pessoa de cada.',
  'Paste the other pedigree here (Progeny/Invitae XML, OPX JSON, GA4GH FHIR, PED, GEDCOM or BOADICEA), or select a file.': 'Cole aqui o outro heredograma (XML Progeny/Invitae, JSON do OPX, GA4GH FHIR, PED, GEDCOM ou BOADICEA) ou selecione um arquivo.',
  'Could not read this pedigree: ': 'Não foi possível ler este heredograma: ',
  'people read from the other pedigree.': 'pessoas lidas do outro heredograma.',
  'How are the two pedigrees connected?': 'Como os dois heredogramas se ligam?',
  'Same person in both': 'Mesma pessoa nos dois',
  'The two drawings of this person become one; the data in this pedigree are kept and the other only fills in what is missing.': 'Os dois desenhos desta pessoa viram um só; os dados deste heredograma são mantidos e o outro só completa o que faltar.',
  'Make them a couple': 'Formar um casal', 'Draws a partnership between the two people.': 'Desenha uma união entre as duas pessoas.',
  'In this pedigree': 'Neste heredograma', 'In the other pedigree': 'No outro heredograma',
  'Unable to merge: ': 'Não foi possível unir: ', 'Unable to split: ': 'Não foi possível dividir: ',
  'Keep only one part of this pedigree, or download that part as a separate file. Keeping a part can be undone.': 'Mantenha só uma parte deste heredograma ou baixe essa parte como um arquivo separado. Manter uma parte pode ser desfeito.',
  'Family of origin': 'Família de origem',
  'Parents, siblings, grandparents and the rest of the family above; without partners and children.': 'Pais, irmãos, avós e o restante da família acima; sem parceiros e filhos.',
  'Descendants': 'Descendentes',
  'Partners, children, grandchildren; without parents. Partners are kept without their own families.': 'Parceiros, filhos, netos; sem os pais. Os parceiros ficam sem as próprias famílias.',
  'Their side of a couple': 'O seu lado de um casal',
  'Separates the families of a couple: the partner and their children stay, the partner\'s family does not.': 'Separa as famílias de um casal: o(a) parceiro(a) e os filhos do casal ficam, a família do(a) parceiro(a) não.',
  'Keeps': 'Mantém', 'This part is the whole pedigree.': 'Esta parte é o heredograma inteiro.',
  'Keep only this part': 'Manter só esta parte', 'Download this part (XML)': 'Baixar esta parte (XML)',
  'Choose a person': 'Escolha uma pessoa', 'Choose one person in each pedigree': 'Escolha uma pessoa em cada heredograma',
  'These two people are not a couple': 'Estas duas pessoas não formam um casal',
  'Both copies of this person have parents: keep the parents in only one of the pedigrees': 'As duas cópias desta pessoa têm pais: mantenha os pais em apenas um dos heredogramas',
  'The two people have different sexes': 'As duas pessoas têm sexos diferentes',
  'The pedigree would be split into disconnected parts': 'O heredograma ficaria dividido em partes desconectadas',
  'A person cannot be their own ancestor': 'Uma pessoa não pode ser ancestral de si mesma',
  'A person can only have one set of parents': 'Uma pessoa só pode ter um par de pais',
  'Unsupported pedigree: some components of the imported pedigree are disconnected from each other': 'Heredograma não suportado: algumas partes do heredograma importado estão desconectadas entre si',
  'Error importing pedigree: ': 'Erro ao importar o heredograma: ',
  'The FHIR pedigree contains a disconnected component. Check the family links or export the original pedigree again with the updated OPX.': 'O heredograma FHIR contém um grupo desconectado. Confira os vínculos familiares ou exporte novamente o heredograma original com o OPX atualizado.',
  // Family history summary
  'Family history summary': 'Resumo da história familiar', 'Language': 'Idioma', 'Copy': 'Copiar',
  'All blood relatives': 'Todos os parentes consanguíneos',
  'List relatives without conditions': 'Listar parentes sem condições', 'Include first names': 'Incluir primeiros nomes',
  'Include the proband': 'Incluir o probando',
  'One line per relative with ages, conditions, test results and comments, ready to paste into the medical record. Review it before use.': 'Uma linha por familiar com idades, condições, resultados de testes e comentários, pronta para colar no prontuário. Revise antes de usar.',
  // PNG export and copy as image
  'Image options:': 'Opções da imagem:', 'Resolution ': 'Resolução ', 'Transparent background': 'Fundo transparente',
  'Copy as image': 'Copiar como imagem', 'Image copied to the clipboard': 'Imagem copiada para a área de transferência',
  'PNG saved': 'PNG salvo', 'reduced to fit the browser limit': 'reduzida ao limite do navegador',
  'Could not copy the image:': 'Não foi possível copiar a imagem:', 'Could not create the image:': 'Não foi possível criar a imagem:',
  'This browser cannot copy images to the clipboard.': 'Este navegador não consegue copiar imagens para a área de transferência.',
  'The image is too large to draw.': 'A imagem é grande demais para ser desenhada.',
  'The drawing could not be converted to an image.': 'Não foi possível converter o desenho em imagem.',
  // SVG export options
  'SVG export options:': 'Opções de exportação para SVG:', 'Include legend': 'Incluir legenda',
  // Pedigree header and chart notes
  'Family': 'Família', 'Title': 'Título', 'Family (name or ID)': 'Família (nome ou ID)',
  'Notes (printed at the bottom of the PDF)': 'Observações (impressas no rodapé do PDF)',
  'Pedigree information': 'Informações do heredograma', 'Title and header': 'Título e cabeçalho',
  'Shown above the chart and printed as the header and footer of the PDF.': 'Exibidas acima do heredograma e impressas no cabeçalho e no rodapé do PDF.',
  'e.g. Hereditary cancer evaluation': 'ex.: Avaliação de câncer hereditário', 'Remove header': 'Remover cabeçalho',
  'Edit the pedigree information': 'Editar as informações do heredograma',
  'Edited the pedigree information': 'Editou as informações do heredograma',
  'Removed the pedigree information': 'Removeu as informações do heredograma',
  'Add another condition…': 'Adicionar outra condição…', 'Choose a condition…': 'Escolher uma condição…',
  'Add a disorder…': 'Adicionar condição…', 'Add a phenotype…': 'Adicionar característica…',
  'Phenotypes absent (ruled out)': 'Características ausentes (descartadas)', 'Add an absent phenotype…': 'Adicionar característica ausente…',
  'Add a gene…': 'Adicionar gene…',
  'Add several conditions caused by the same variant, for example breast and ovarian cancer: a relative with any of them counts as affected.': 'Adicione várias condições causadas pela mesma variante, por exemplo câncer de mama e de ovário: o parente com qualquer uma delas conta como afetado.',
  'Condition color': 'Cor da condição', 'Other color': 'Outra cor', 'Automatic color': 'Cor automática',
  'Click to change the color': 'Clique para mudar a cor', 'Rename': 'Renomear',
  'Renamed the condition': 'Renomeou a condição', 'Click to rename or change the color': 'Clique para renomear ou mudar a cor', 'Changed the color of': 'Mudou a cor de',
  'MONDO code': 'Código MONDO', 'Link MONDO': 'Vincular',
  'Link to MONDO': 'Vincular ao MONDO',
  'Search current name': 'Buscar nome atual',
  'Search for this diagnosis in EMBL-EBI OLS': 'Buscar este diagnóstico no OLS do EMBL-EBI',
  'Name, synonym or code': 'Nome, sinônimo ou código',
  'Searching MONDO…': 'Buscando no MONDO…',
  'No available MONDO matches.': 'Nenhum resultado disponível no MONDO.',
  'MONDO search unavailable. Try again or paste a code.': 'Busca no MONDO indisponível. Tente de novo ou cole um código.',
  'Use the MONDO search below to link a code.': 'Use a busca MONDO abaixo para vincular um código.',
  'Another diagnosis already uses this name. No diagnoses were merged.': 'Outro diagnóstico já usa esse nome. Nenhum diagnóstico foi unido.',
  'Linked MONDO code': 'Vinculou código MONDO',
  'Enter a MONDO code with seven digits.': 'Digite um código MONDO com sete dígitos.',
  'This MONDO code is already used in this pedigree. No diagnoses were merged.': 'Este código MONDO já está em uso neste heredograma. Nenhum diagnóstico foi unido.',
  'This diagnosis has conflicting details. No changes were made.': 'Há detalhes conflitantes neste diagnóstico. Nenhuma alteração foi feita.',
  'Search terms go to EMBL-EBI OLS. The code applies to everyone with this diagnosis.': 'A busca envia o termo ao OLS do EMBL-EBI. O código vale para todas as pessoas com este diagnóstico.',
  'Add note on chart': 'Adicionar nota no heredograma', 'Note on the chart': 'Nota no heredograma',
  'Edit note': 'Editar nota', 'New note': 'Nova nota', 'Text shown on the chart': 'Texto exibido no heredograma',
  'Drag the note to move it. Ctrl+Enter saves.': 'Arraste a nota para movê-la. Ctrl+Enter salva.', 'Delete': 'Excluir',
  'Moved a note on the chart': 'Moveu uma nota no heredograma', 'Added a note on the chart': 'Adicionou uma nota no heredograma',
  'Removed a note from the chart': 'Removeu uma nota do heredograma', 'Edited a note on the chart': 'Editou uma nota no heredograma',
  'Include header and footer (title, family, date, author, notes)': 'Incluir cabeçalho e rodapé (título, família, data, autor, observações)',
  'Black and white (conditions drawn with fill patterns)': 'Preto e branco (condições com padrões de preenchimento)',
  // Cascade testing help
  'Help': 'Ajuda', 'Blood relatives who may share the familial variant.': 'Parentes consanguíneos que podem ter a variante familiar.',
  'Carrier frequency': 'Frequência de portadores', 'Familial variant': 'Variante familiar',
  'Population carrier frequency. Used to estimate whether both variants of a biallelic index came from one common ancestor (more likely in consanguineous families and for rare variants).': 'Frequência de portadores na população. Usada para estimar se as duas variantes de um caso índice bialélico vieram de um ancestral comum (mais provável em famílias consanguíneas e em variantes raras).',
  'Relatives younger than this are listed but not preselected. Relatives of unknown age are preselected.': 'Parentes mais novos aparecem na lista, mas não são pré-selecionados. Parentes sem idade informada são pré-selecionados.',
  'Optional. Printed in the list and the CSV. When the index has positive tests in several genes, naming the gene here selects which one is the familial variant.': 'Opcional. Aparece na lista e no CSV. Se o caso índice tiver testes positivos em vários genes, citar o gene aqui define qual é a variante familiar.',
  'Relatives with this condition count as affected, the others as unaffected (when that option is on). By default, the condition of the index person.': 'Parentes com esta condição contam como afetados e os demais como não afetados (se essa opção estiver ligada). Por padrão, a condição do caso índice.',
  'Share of carriers whose variant is new, so the parents do not carry it.': 'Proporção de portadores cuja variante é nova, ou seja, os pais não a têm.',
  'Age range in which carriers who become affected show signs. 0 to 0 means at birth (congenital). Unaffected relatives younger than the range are less informative.': 'Faixa de idade em que os portadores que adoecem apresentam sinais. 0 a 0 significa ao nascer (congênito). Parentes não afetados mais novos que a faixa são menos informativos.',
  'de novo': 'de novo', 'penetrance': 'penetrância', 'Age / status': 'Idade / status',
  // Find people (search panel)
  'Find people': 'Buscar pessoas', 'Edit search': 'Editar busca', 'Search:': 'Busca:',
  'person found': 'pessoa encontrada', 'people found': 'pessoas encontradas',
  'Quick:': 'Rápido:', 'Combine filters': 'Combinar filtros', 'all filters (AND)': 'todos os filtros (E)',
  'any filter (OR)': 'qualquer filtro (OU)', 'People who match': 'Pessoas que atendem a', 'Add filter': 'Adicionar filtro',
  'Fade the others': 'Esmaecer as demais', 'Clear': 'Limpar', 'Clinical status': 'Status clínico',
  'Condition': 'Condição', 'Any condition': 'Qualquer condição', 'any condition': 'qualquer condição',
  'at most': 'no máximo', 'at least': 'no mínimo', 'between': 'entre', 'Genetic test': 'Teste genético',
  'positive': 'positivo', 'negative': 'negativo', 'VUS': 'VUS', 'unknown / pending': 'desconhecido / pendente',
  'any result': 'qualquer resultado', 'not tested': 'não testado', 'any gene': 'qualquer gene',
  'Sex': 'Sexo', 'Life status': 'Status vital', 'blood relative of': 'parente consanguíneo de',
  'ancestor of': 'ancestral de', 'descendant of': 'descendente de', 'sibling of': 'irmão(ã) de', 'partner of': 'parceiro(a) de',
  'up to 2nd degree': 'até 2º grau', 'up to 3rd degree': 'até 3º grau', 'any degree': 'qualquer grau',
  'Phenotype (HPO)': 'Fenótipo (HPO)', 'Any phenotype': 'Qualquer fenótipo', 'Name, ID or comment': 'Nome, ID ou comentário',
  'contains': 'contém', 'does not contain': 'não contém', 'Other': 'Outro', 'Twin': 'Gemelar', 'With comments': 'Com comentários',
  'is': 'é', 'is not': 'não é', 'has': 'tem', 'does not have': 'não tem', 'and': 'e', 'or': 'ou', 'of': 'de',
  'Positive genetic test': 'Teste genético positivo', 'Diagnosed at 50 or younger': 'Diagnóstico até 50 anos',
  'Living untested relatives of the proband': 'Parentes vivos não testados do probando',
  'Ancestors of the proband': 'Ancestrais do probando', 'Filter': 'Filtro', 'Operator': 'Operador', 'Value': 'Valor',
  'Person': 'Pessoa', 'Type to search': 'Digite para buscar', 'Remove filter': 'Remover filtro',
  'Add a filter or choose a quick search.': 'Adicione um filtro ou escolha uma busca rápida.',
  'person': 'pessoa', 'people': 'pessoas', 'Nobody matches these filters.': 'Ninguém atende a esses filtros.',
  'Details': 'Detalhes',
  // Standard nomenclature, cascade testing and modification history
  'History': 'Histórico', 'Analysis': 'Análise', 'Cascade': 'Cascata',
  'Standard Nomenclature (I-1, II-3...)': 'Nomenclatura padrão (I-1, II-3...)',
  'Number generations with Roman numerals and individuals from left to right, as in clinical pedigree notation.': 'Numera as gerações em algarismos romanos e as pessoas da esquerda para a direita, como na notação clínica de heredogramas.',
  'Cascade testing': 'Teste em cascata', 'Index': 'Caso índice', 'List': 'Lista', 'Clear highlight': 'Remover destaque',
  'Blood relatives of the index person who may share the familial variant. Only untested relatives without the diagnosis are preselected: those already tested or diagnosed, deceased, unborn, not in contact or under the minimum age are listed but not preselected. Relatives of unknown age are preselected and marked.': 'Parentes consanguíneos do caso índice que podem compartilhar a variante familiar. Só são pré-selecionados os não testados e sem o diagnóstico: os já testados ou diagnosticados, falecidos, não nascidos, sem contato ou abaixo da idade mínima aparecem na lista, mas não são pré-selecionados. Parentes sem idade informada são pré-selecionados e sinalizados.',
  'Already diagnosed': 'Já diagnosticado',
  'Restore default selection': 'Restaurar seleção padrão',
  'Select again the untested, undiagnosed relatives at risk': 'Selecionar de novo os parentes em risco não testados e sem diagnóstico',
  'Adopted individuals are not counted as blood relatives of their adoptive family.': 'Pessoas adotadas não são consideradas parentes consanguíneas da família adotiva.',
  'Already tested': 'Já testado', 'Model and evidence': 'Modelo e evidências', 'Anyone marked as affected': 'Qualquer pessoa marcada como afetada',
  'Condition used for phenotypes': 'Condição usada para os fenótipos', 'De novo (% of carriers)': 'De novo (% dos portadores)',
  'Penetrance in carriers (%)': 'Penetrância nos portadores (%)', 'Penetrance in hemizygous males and homozygous females (%)': 'Penetrância em homens hemizigotos e mulheres homozigotas (%)',
  'in hemizygous males and homozygous females': 'em homens hemizigotos e mulheres homozigotas',
  'One or two copies possible': 'Uma ou duas cópias possíveis',
  'Approximate compatibility scores. Verify independently before clinical use.': 'Escores de compatibilidade aproximados. Verifique de forma independente antes do uso clínico.',
  'Penetrance in biallelic individuals (%)': 'Penetrância em bialélicos (%)',
  'Penetrance in heterozygous females (%)': 'Penetrância em mulheres heterozigotas (%)',
  'Age at onset (0 to 0 = at birth)': 'Idade de início (0 a 0 = ao nascer)', 'to': 'a', 'years': 'anos',
  'Use phenotypes of relatives': 'Usar fenótipos dos parentes',
  'Relatives without the condition recorded are unaffected': 'Parentes sem a condição registrada são não afetados',
  'Familial alleles used:': 'Alelos familiares utilizados:',
  'No unambiguous familial allele selected: molecular evidence ignored.': 'Nenhum alelo familiar inequívoco selecionado: evidência molecular ignorada.',
  'Use scoped molecular test results': 'Usar resultados moleculares com escopo definido',
  'Assumed performance of all included targeted tests; adjust to the laboratory assay.': 'Desempenho presumido de todos os testes direcionados incluídos; ajuste conforme o ensaio laboratorial.',
  'Targeted test sensitivity (%)': 'Sensibilidade do teste direcionado (%)',
  'Targeted test specificity (%)': 'Especificidade do teste direcionado (%)',
  'Screening sensitivity (%)': 'Sensibilidade do rastreamento (%)',
  'Screening specificity (%)': 'Especificidade do rastreamento (%)',
  'I confirm that same-gene negative screens cover all selected familial variants': 'Confirmo que os rastreamentos negativos do mesmo gene abrangem todas as variantes familiares selecionadas',
  'Unscoped marks and different variants are ignored. Screening requires confirmed coverage and sensitivity/specificity.': 'Marcas sem escopo e variantes diferentes são ignoradas. Para rastreamento, confirme a cobertura e informe sensibilidade e especificidade.',
  'unscoped or unusable test results ignored': 'resultados sem escopo ou não utilizáveis ignorados',
  'Use test results (+ / −) and carrier marks': 'Usar resultados de teste (+ / −) e marcas de portador',
  'De novo examples: about 1/3 of isolated males for lethal X-linked conditions (Haldane); about 50% in NF1; about 80% in achondroplasia; rare in late-onset cancer syndromes.': 'Exemplos de de novo: cerca de 1/3 dos homens isolados em condições ligadas ao X letais (Haldane); cerca de 50% na NF1; cerca de 80% na acondroplasia; raro em síndromes de câncer de início tardio.',
  'Chances follow the selected mode of inheritance through the pedigree and are updated with the phenotypes and test results recorded in it, using the model below. Review the de novo proportion and penetrance for the condition.': 'As chances seguem o modo de herança selecionado pelo heredograma e são atualizadas com os fenótipos e resultados de teste registrados nele, conforme o modelo abaixo. Revise a proporção de novo e a penetrância para a condição.',
  'chance the variant arose de novo in the index': 'de chance de a variante ter surgido de novo no caso índice',
  'Evidence:': 'Evidências:', 'affected': 'afetados', 'unaffected': 'não afetados', 'tested': 'testados',
  'The recorded phenotypes and test results contradict each other under this mode of inheritance.': 'Os fenótipos e resultados de teste registrados se contradizem neste modo de herança.',
  'Penetrance': 'Penetrância', 'in heterozygous females': 'em mulheres heterozigotas', 'Age at onset': 'Idade de início',
  'Inheritance': 'Herança', 'Index genotype': 'Genótipo do caso índice',
  'Population carrier frequency': 'Frequência de portadores na população', '1 in': '1 em',
  'chance both variants come from one common ancestor': 'de chance de as duas variantes virem de um ancestral comum',
  'Autosomal dominant': 'Autossômica dominante', 'Autosomal recessive': 'Autossômica recessiva',
  'X-linked recessive': 'Recessiva ligada ao X', 'X-linked dominant': 'Dominante ligada ao X',
  'Mitochondrial': 'Mitocondrial', 'Y-linked': 'Ligada ao Y',
  'One variant (heterozygous carrier)': 'Uma variante (portador heterozigoto)',
  'Two variants (biallelic, affected)': 'Duas variantes (bialélico, afetado)',
  'Chances are prior risks that follow the selected mode of inheritance through the pedigree. They assume no de novo variants and do not take into account results or phenotypes of other relatives.': 'As chances são riscos a priori calculados seguindo o modo de herança selecionado pelo heredograma. Elas pressupõem ausência de variantes de novo e não consideram resultados ou fenótipos de outros parentes.',
  'Y-linked variants are only carried by males: choose a male index person.': 'Variantes ligadas ao Y só ocorrem em homens: escolha um caso índice do sexo masculino.',
  'Each mode has equal weight. Scores compare average phenotype likelihoods across a grid of penetrance and de novo values. They are exploratory and cannot diagnose the condition or estimate its probability.': 'Cada padrão tem o mesmo peso. Os escores comparam as verossimilhanças médias dos fenótipos para diferentes valores de penetrância e de proporção de variantes de novo. São exploratórios e não permitem diagnosticar a condição ou estimar sua probabilidade.',
  'All modes use the same clinical observations and age settings. Missing diagnoses are ignored unless you count those relatives as unaffected. Molecular tests affect only the selected risk model.': 'Todos os padrões usam as mesmas observações clínicas e configurações de idade. A ausência de registro é ignorada, salvo se você considerar esses parentes não afetados. Testes moleculares afetam apenas o modelo de risco selecionado.',
  'Recessive inheritance assumes a biallelic index. The mitochondrial model assumes maternal transmission to all children and does not model heteroplasmy. Y-linked inheritance is available manually.': 'A herança recessiva pressupõe um caso índice bialélico. O modelo mitocondrial pressupõe transmissão materna a todos os filhos e não modela heteroplasmia. A herança ligada ao Y está disponível para seleção manual.',
  'Enable phenotype evidence to compare inheritance modes.': 'Ative o uso de fenótipos para comparar os padrões de herança.',
  'Could not calculate compatibility for all inheritance modes.': 'Não foi possível calcular a compatibilidade de todos os padrões de herança.',
  'at risk': 'em risco', 'not at risk with this inheritance': 'sem risco nesta herança',
  'relative left out by the recorded phenotypes and tests': 'parente excluído pelos fenótipos e testes registrados',
  'relatives left out by the recorded phenotypes and tests': 'parentes excluídos pelos fenótipos e testes registrados',
  'Do not count them as unaffected': 'Não contar como não afetados',
  'These relatives could carry the variant under this mode of inheritance, but the model rules them out: with the penetrance and age at onset set in it, a carrier would already be affected, and they are not recorded as affected (or a test result excludes them).': 'Estes parentes poderiam ter a variante neste modo de herança, mas o modelo os exclui: com a penetrância e a idade de início definidas nele, um portador já estaria afetado, e eles não estão registrados como afetados (ou um resultado de teste os exclui).',
  'If the condition has incomplete or late penetrance, set the penetrance and the age at onset in "Model and evidence", or stop counting relatives without the condition as unaffected.': 'Se a condição tem penetrância incompleta ou tardia, ajuste a penetrância e a idade de início em "Modelo e evidências", ou deixe de contar como não afetados os parentes sem a condição registrada.',
  'No relatives at risk within the selected degree. Add parents, siblings or children to the index person, or check the mode of inheritance.': 'Nenhum parente em risco no grau selecionado. Adicione pais, irmãos ou filhos ao caso índice ou confira o modo de herança.',
  'Carrier': 'Portador', 'If positive': 'Se positivo',
  'Chance of carrying the variant': 'Chance de ter a variante', 'Chance of being a carrier': 'Chance de ser portador',
  'Chance of being affected': 'Chance de ser afetado',
  'Obligate carrier': 'Portador obrigatório', 'Obligate biallelic': 'Bialélico obrigatório',
  'At risk of the condition': 'Em risco para a condição',
  'Heterozygous carrier (usually unaffected)': 'Portador heterozigoto (geralmente não afetado)',
  'Hemizygous: affected': 'Hemizigoto: afetado',
  'Heterozygous carrier (may have mild signs)': 'Portadora heterozigota (pode ter sinais leves)',
  'Affected if male, carrier if female': 'Afetado se homem, portadora se mulher',
  'Heterozygous: at risk (often milder)': 'Heterozigota: em risco (geralmente mais leve)',
  'At risk (variable, heteroplasmy); does not transmit': 'Em risco (variável, heteroplasmia); não transmite',
  'At risk (variable, heteroplasmy); transmits to all children': 'Em risco (variável, heteroplasmia); transmite a todos os filhos',
  'Hemizygous: at risk; transmits to all sons': 'Hemizigoto: em risco; transmite a todos os filhos homens',
  'Carrier if one variant, affected if both': 'Portador se uma variante, afetado se as duas',
  'Index person': 'Caso índice', 'Relatives': 'Parentes', 'Minimum age': 'Idade mínima',
  'Familial variant or condition (optional)': 'Variante ou condição familiar (opcional)',
  'Familial variant or condition': 'Variante ou condição familiar',
  'e.g. BRCA2 c.5946del': 'ex.: BRCA2 c.5946del',
  'First-degree relatives': 'Parentes de 1º grau', 'Up to 2nd degree': 'Até 2º grau', 'Up to 3rd degree': 'Até 3º grau',
  'listed': 'listados', 'selected to approach': 'selecionados para contato', 'already tested': 'já testados',
  'No blood relatives found within the selected degree. Add parents, siblings or children to the index person.': 'Nenhum parente consanguíneo encontrado no grau selecionado. Adicione pais, irmãos ou filhos ao caso índice.',
  'ID': 'ID', 'Relationship': 'Parentesco', 'Degree': 'Grau', 'Chance': 'Chance', 'Age': 'Idade', 'Status': 'Status',
  'Results': 'Resultados', 'Note': 'Observação', 'Approach': 'Contatar', 'Chance of sharing variant': 'Chance de compartilhar a variante',
  'Approach this relative': 'Contatar este parente', 'Show on chart': 'Mostrar no heredograma',
  'Highlight on chart': 'Destacar no heredograma', 'Export CSV': 'Exportar CSV', 'Copy list': 'Copiar lista',
  'Could not copy automatically. Please use Export CSV instead.': 'Não foi possível copiar automaticamente. Use Exportar CSV.',
  'Unborn': 'Não nascido', 'Deceased': 'Falecido', 'Not in contact': 'Sem contato', 'Unknown age': 'Idade desconhecida',
  'Under minimum age': 'Abaixo da idade mínima', 'Alive': 'Vivo', 'Stillborn': 'Natimorto', 'Miscarriage': 'Aborto espontâneo',
  'Aborted': 'Aborto induzido', 'Carrier': 'Portador', 'Affected': 'Afetado', 'Pre-symptomatic': 'Pré-sintomático',
  'Tested positive (+)': 'Testado positivo (+)', 'Tested negative (−)': 'Testado negativo (−)',
  'Documented evaluation (*)': 'Avaliação documentada (*)',
  '1st degree': '1º grau', '2nd degree': '2º grau', '3rd degree': '3º grau',
  'Proband': 'Probando', 'Unnamed': 'Sem nome', 'Yes': 'Sim', 'No': 'Não', 'Date': 'Data',
  'Modification history': 'Histórico de modificações',
  'Timeline of changes made in this session. Restore any earlier version still available; restoring is also recorded.': 'Linha do tempo das alterações feitas nesta sessão. Restaure qualquer versão anterior ainda disponível; a restauração também fica registrada.',
  'Your name or initials (recorded with each change)': 'Seu nome ou iniciais (registrado em cada alteração)',
  'e.g. FP': 'ex.: FP', 'Export log (CSV)': 'Exportar registro (CSV)', 'No changes yet.': 'Nenhuma alteração ainda.',
  'Current': 'Atual', 'Restore': 'Restaurar', 'Time': 'Hora', 'Author': 'Autor', 'Action': 'Ação', 'Change': 'Alteração',
  'change': 'alteração', 'undo': 'desfazer', 'redo': 'refazer', 'restore': 'restauração',
  'Info': 'Informações', 'Output': 'Saída', 'Load': 'Carregar', 'Edit': 'Editar', 'Reset': 'Redefinir',
  'Unsuported browser mode': 'Modo de navegador não compatível', 'Export': 'Exportar', 'Close': 'Fechar',
  'Could not confirm that the latest changes were saved. Please try again before closing.': 'Não foi possível confirmar o salvamento das últimas alterações. Tente novamente antes de fechar.',
  'Open XML': 'Abrir XML', 'Save XML': 'Salvar XML', 'Rename XML': 'Renomear XML', 'Templates': 'Modelos',
  'Import': 'Importar', 'Undo': 'Desfazer', 'Redo': 'Refazer', 'Re-layout': 'Reorganizar',
  'Labels': 'Rótulos', 'Clear all': 'Limpar tudo', 'Menu': 'Menu', 'Google Drive': 'Google Drive',
  'Based on ': 'Baseado no ', ' by PhenoTips': ' da PhenoTips',
  'Pan': 'Mover', 'Zoom': 'Zoom', 'Drag to zoom': 'Arraste para ajustar o zoom',
  'Maintained by Fabiano Poswar': 'Mantido por Fabiano Poswar',
  'Free and open-source': 'Software livre e de código aberto',
  'Zoom in': 'Aumentar zoom', 'Zoom out': 'Diminuir zoom',
  'Drop pedigree file here to import': 'Solte aqui o arquivo de heredograma para importar',
  'Select an XML file from Google Drive:': 'Selecione um arquivo XML do Google Drive:',
  'Loading files...': 'Carregando arquivos...', 'No XML files found in the configured folder.': 'Nenhum arquivo XML encontrado na pasta configurada.',
  'File': 'Arquivo', 'Last modified': 'Última modificação', 'Open': 'Abrir', 'Cancel': 'Cancelar',
  'Open XML from Drive': 'Abrir XML do Drive', 'Error importing XML file: ': 'Erro ao importar arquivo XML: ',
  'Error loading file from Drive: ': 'Erro ao carregar arquivo do Drive: ',
  'Drive returned no XML. Check the file version history in Google Drive. The file was not opened.': 'O Drive não retornou conteúdo XML. Verifique o histórico de versões no Google Drive. O arquivo não foi aberto.',
  'Drive could not confirm the save. Keep this tab open, export a separate XML copy and retry saving.': 'O Drive não confirmou o salvamento. Mantenha esta aba aberta, exporte uma cópia em XML e tente salvar novamente.',
  'Wait for Drive to finish saving before opening another file.': 'Aguarde o Drive terminar de salvar antes de abrir outro arquivo.',
  'Drive could not confirm the last save. Open another file and risk losing changes?': 'O Drive não confirmou o último salvamento. Abrir outro arquivo mesmo com o risco de perder alterações?',
  'You returned to a different pedigree. Drive autosave has been disconnected.': 'Você voltou a outro heredograma. O salvamento automático no Drive foi desconectado.',
  'No file currently loaded from Drive to rename.': 'Não há arquivo do Drive carregado para renomear.',
  'File renamed successfully to "': 'Arquivo renomeado com sucesso para "',
  'Error renaming file: ': 'Erro ao renomear arquivo: ',
  'No pedigree to save. Create or import a pedigree first.': 'Não há heredograma para salvar. Crie ou importe um primeiro.',
  'File "': 'Arquivo "', ' saved successfully!': ' salvo com sucesso!', 'Error saving: ': 'Erro ao salvar: ',
  ' created successfully!': ' criado com sucesso!', 'Error creating file: ': 'Erro ao criar arquivo: ',
  'Data format:': 'Formato dos dados:', 'Which of the following fields should be used to generate person IDs?': 'Qual dos campos a seguir deve ser usado para gerar os IDs das pessoas?',
  'External ID': 'ID externo', 'Name': 'Nome', 'None, generate new numeric ID for everyone': 'Nenhum; gerar novos IDs numéricos',
  'Privacy export options:': 'Opções de privacidade da exportação:', 'All data': 'Todos os dados',
  'Remove personal information (name and age)': 'Remover informações pessoais (nome e idade)',
  'Remove personal information (name, age, and identifier)': 'Remover informações pessoais (nome, idade e identificador)',
  'Display the external identifier (e.g. [ID-123]) under each person.': 'Exibir o identificador externo (por exemplo, [ID-123]) abaixo de cada pessoa.',
  'Remove personal information and free-form comments': 'Remover informações pessoais e comentários livres',
  'PDF export options:': 'Opções de exportação para PDF:', 'Page Size ': 'Tamanho da página ',
  'Page Orientation ': 'Orientação da página ', 'Landscape': 'Paisagem', 'Portrait': 'Retrato',
  'Legend Position ': 'Posição da legenda ', 'Top Left': 'Superior esquerdo', 'Top Right': 'Superior direito',
  'Bottom Left': 'Inferior esquerdo', 'Bottom Right': 'Inferior direito',
  'Embed XML data in PDF (allows updating)': 'Incluir dados XML no PDF (permite atualização)',
  'Show generation (I, II, III...) and individual (1, 2, 3...) numbers': 'Exibir números das gerações (I, II, III...) e das pessoas (1, 2, 3...)',
  'Options:': 'Opções:', 'Copy to clipboard': 'Copiar para a área de transferência', 'Pedigree export': 'Exportar heredograma',
  'Import data:': 'Importar dados:', 'Select a local file to be imported': 'Selecione um arquivo local para importar',
  'AI / LLM Assistant': 'Assistente de IA / LLM', 'Generate Pedigree XML from Clinical Notes': 'Gerar XML de heredograma a partir de anotações clínicas',
  'Copy LLM Instructions (.md)': 'Copiar instruções para LLM (.md)', 'Copied!': 'Copiado!',
  'Download LLMInstructions.md': 'Baixar LLMInstructions.md',
  'Could not copy automatically. Please use the Download button instead.': 'Não foi possível copiar automaticamente. Use o botão Baixar.',
  'Data format:': 'Formato dos dados:', 'PED or LINKAGE (pre- or post- makeped)': 'PED ou LINKAGE (antes ou depois do makeped)',
  'Treat non-standard phenotype values as new disorders': 'Tratar valores de fenótipo fora do padrão como novas condições',
  "Mark all patients with known disorder status with 'documented evaluation' mark": "Marcar todos os pacientes com estado da condição conhecido como 'avaliação documentada'",
  "Save individual IDs as given in the input data as 'external ID'": "Salvar os IDs individuais conforme os dados de entrada como 'ID externo'",
  'Options:': 'Opções:', 'Pedigree import': 'Importar heredograma', 'This PDF does not contain embedded Pedigree data.': 'Este PDF não contém dados de heredograma incorporados.',
  'Nothing to import!': 'Não há nada para importar!', 'Label Display Options': 'Opções de exibição dos rótulos',
  'Name Display Format': 'Formato de exibição do nome', 'Full Name': 'Nome completo', 'First & Last Name': 'Nome e sobrenome',
  'First Name Only': 'Somente o primeiro nome', 'Hide Names': 'Ocultar nomes',
  'Select All': 'Selecionar tudo', 'Deselect All': 'Desmarcar tudo', 'Confirm': 'Confirmar',
  'Choose Common Children': 'Escolher filhos em comum', 'Male': 'Masculino', 'Female': 'Feminino', 'Unknown': 'Desconhecido',
  'Please select a pedigree template': 'Selecione um modelo de heredograma', 'Loading list of templates...': 'Carregando lista de modelos...',
  'Loading...': 'Carregando...', 'Your browser does not support all the features required for Pedigree Editor, so pedigree is displayed in read-only mode (and may have quirks).': 'Seu navegador não oferece suporte a todos os recursos necessários para o Editor de Heredogramas. O heredograma será exibido em modo somente leitura e pode apresentar limitações.',
  'All highlighted nodes will be removed. Do you want to proceed?': 'Todos os elementos destacados serão removidos. Deseja continuar?',
  'This person already has the specified disorder': 'Esta pessoa já tem a condição especificada',
  "This person doesn't have the specified disorder": 'Esta pessoa não tem a condição especificada',
  'This person already has the specified phenotype': 'Esta pessoa já tem o fenótipo especificado',
  'This person doesn\'t have the specified HPO term': 'Esta pessoa não tem o termo HPO especificado',
  'Unsupported file type: ': 'Tipo de arquivo não compatível: ', '\n\nCompatible formats: ': '\n\nFormatos compatíveis: ',
  'The file is empty.': 'O arquivo está vazio.', 'Error reading file "': 'Erro ao ler o arquivo "',
  'Error importing file "': 'Erro ao importar o arquivo "', 'Import pedigree from "': 'Importar o heredograma de "',
  '"?\n\nThis will replace the current pedigree.': '"?\n\nIsso substituirá o heredograma atual.',
  'Your browser is not supported and is unable to load and display any pedigrees.': 'Seu navegador não é compatível e não consegue carregar nem exibir heredogramas.',
  'GA4GH Export Error: ': 'Erro na exportação GA4GH: '
  , 'Create a person of male gender': 'Criar uma pessoa do sexo masculino'
  , 'Create a person of female gender': 'Criar uma pessoa do sexo feminino'
  , 'Create a person of unknown gender': 'Criar uma pessoa de sexo desconhecido'
  , 'Create twins (expandable to triplets or more)': 'Criar gêmeos (expansível para trigêmeos ou mais)'
  , 'Create a node representing multiple siblings': 'Criar um elemento que representa vários irmãos'
  , 'Make this person a twin of an existing sibling': 'Tornar esta pessoa gêmea de um irmão já existente'
  , 'No children': 'Sem filhos', 'Multiple': 'Múltiplos', 'Twins': 'Gêmeos', 'Infertile': 'Infértil'
  , 'Mark as childless by choice': 'Marcar como sem filhos por opção', 'Mark as infertile': 'Marcar como infértil'
  , 'Choose which information to display directly in the label box below individuals:': 'Escolha quais informações exibir diretamente no rótulo abaixo das pessoas:'
  , 'Diagnoses (Disorders)': 'Diagnósticos (condições)'
  , 'Display clinical diagnoses (e.g. Fabry disease, Down syndrome) on affected individuals.': 'Exibir diagnósticos clínicos (por exemplo, doença de Fabry, síndrome de Down) nas pessoas afetadas.'
  , 'Phenotypes (HPO Terms)': 'Fenótipos (termos HPO)'
  , 'Display Human Phenotype Ontology terms (e.g. Microcephaly, Seizures) on individuals.': 'Exibir termos da Ontologia do Fenótipo Humano (por exemplo, microcefalia, convulsões) nas pessoas.'
  , 'Candidate Genes': 'Genes candidatos', 'Display candidate genes (e.g. GLA, BRCA1) on individuals.': 'Exibir genes candidatos (por exemplo, GLA, BRCA1) nas pessoas.'
  , 'Comments (Notes)': 'Comentários (anotações)'
  , 'Display free-text clinical notes or testing status (e.g. untested) on individuals.': 'Exibir anotações clínicas em texto livre ou estado dos exames (por exemplo, não testado) nas pessoas.'
  , 'Include Category Indicators': 'Incluir indicadores de categoria'
  , 'Prefix entries with compact visual indicators (⬢ Diagnosis, ◈ Phenotype, ⧓ Gene, 🗎︎ Comment) for clarity.': 'Adicionar indicadores visuais compactos (⬢ diagnóstico, ◈ fenótipo, ⧓ gene, 🗎 comentário) para facilitar a leitura.'
  , "Choose how much of each individual's name to display on the pedigree chart.": 'Escolha quanto do nome de cada pessoa será exibido no heredograma.'
  , 'Done': 'Concluído', 'Select an XML file from Google Drive:': 'Selecione um arquivo XML do Google Drive:'
  , 'The file is empty.': 'O arquivo está vazio.', 'Please select a pedigree template': 'Selecione um modelo de heredograma'
  , 'The following formats are supported:': 'Os seguintes formatos são compatíveis:'
  , 'To edit: upload PDF to OPX.': 'Para editar: envie o PDF para o OPX.'
  , 'Your browser does not support all the features required for Pedigree Editor, so pedigree is displayed in read-only mode (and may have quirks).\n\nSupported browsers include Firefox v3.5+, Internet Explorer v9+, Chrome, Safari v4+, Opera v10.5+ and most mobile browsers.': 'Seu navegador não oferece suporte a todos os recursos necessários para o Editor de Heredogramas. O heredograma será exibido em modo somente leitura e pode apresentar limitações.\n\nNavegadores compatíveis incluem Firefox v3.5+, Internet Explorer v9+, Chrome, Safari v4+, Opera v10.5+ e a maioria dos navegadores móveis.'
  , 'Your browser is not supported and is unable to load and display any pedigrees.\n\nPlease use a modern browser such as Chrome, Firefox, Safari or Edge.': 'Seu navegador não é compatível e não consegue carregar nem exibir heredogramas.\n\nUse um navegador moderno, como Chrome, Firefox, Safari ou Edge.'
  , 'Shared children': 'Filhos em comum', 'children': 'filhos', ' child': ' filho', ' children': ' filhos'
  , 'The selected individuals will become parents of the selected children.': 'As pessoas selecionadas se tornarão pais dos filhos selecionados.'
  , 'Loading files...': 'Carregando arquivos...', 'No XML files found in the configured folder.': 'Nenhum arquivo XML encontrado na pasta configurada.'
  , 'No file currently loaded from Drive to rename.': 'Não há arquivo do Drive carregado para renomear.'
  , 'The selected file will replace the current pedigree.': 'O arquivo selecionado substituirá o heredograma atual.'
  , 'Unable to load templates.': 'Não foi possível carregar os modelos.'
  , 'Select an import format:': 'Selecione um formato de importação:'
  , 'Import data:': 'Importar dados:', 'Generate Pedigree XML from Clinical Notes': 'Gerar XML de heredograma a partir de anotações clínicas'
  , 'Data format:': 'Formato dos dados:', 'Import options:': 'Opções de importação:'
  , 'PDF export options:': 'Opções de exportação para PDF:', 'Export options:': 'Opções de exportação:'
  , 'There is no pedigree to export.': 'Não há heredograma para exportar.'
  , 'Error importing XML: ': 'Erro ao importar XML: ', 'Error loading file from Drive: ': 'Erro ao carregar arquivo do Drive: '
  , 'The file could not be loaded.': 'Não foi possível carregar o arquivo.'
  , 'Select a local file to be imported': 'Selecione um arquivo local para importar'
  , 'Select a template': 'Selecione um modelo'
  , 'Choose Common Children': 'Escolher filhos em comum'
  , 'Personal': 'Pessoal', 'Clinical': 'Clínico', 'Gender': 'Gênero', 'Identifier': 'Identificador'
  , 'Carrier status': 'Estado de portador', 'Not affected': 'Não afetado', 'Carrier': 'Portador'
  , 'Affected': 'Afetado', 'Pre-symptomatic': 'Pré-sintomático', 'Documented evaluation': 'Avaliação documentada'
  , 'Documented (*)': 'Documentado (*)', 'Positive +': 'Positivo +', 'Negative -': 'Negativo -'
  , 'Disorders': 'Condições', 'Genes': 'Genes', 'Phenotypic features': 'Características fenotípicas'
  , 'Age': 'Idade', 'e.g. 44, 4 mo, 3 wk': 'ex.: 44, 4 meses, 3 semanas'
  , 'Date of birth': 'Data de nascimento', 'Date of death': 'Data do óbito', 'Individual is': 'O indivíduo está'
  , 'Alive': 'Vivo', 'Stillborn': 'Natimorto', 'Deceased': 'Falecido', 'Miscarriage': 'Aborto espontâneo'
  , 'Unborn': 'Não nascido', 'Aborted': 'Aborto induzido', 'Gestation age': 'Idade gestacional'
  , 'Heredity options': 'Opções reprodutivas', 'None': 'Nenhum', 'Childless': 'Sem filhos', 'Adopted': 'Adotado',
  'Adoption': 'Adoção', 'Not adopted': 'Não adotado', 'Adopted in': 'Adotado pela família', 'Placed for adoption': 'Dado em adoção'
  , 'Monozygotic twin': 'Gêmeo monozigótico', 'Twin of': 'Gêmeo de', 'Not a twin': 'Não é gêmeo'
  , 'Distinct sex at birth / gender': 'Sexo ao nascer distinto do gênero'
  // Bennett et al. 2008 / 2022 additions
  , 'Sex assigned at birth': 'Sexo designado ao nascer', 'Not stated': 'Não informado'
  , 'AMAB (assigned male)': 'AMAB (designado masculino)', 'AFAB (assigned female)': 'AFAB (designado feminino)', 'UAAB (unassigned)': 'UAAB (não designado)'
  , 'Reason, if known': 'Motivo, se conhecido', 'e.g. vasectomy, azoospermia': 'ex.: vasectomia, azoospermia'
  , 'Assisted reproduction': 'Reprodução assistida', 'Gamete donor (D)': 'Doador(a) de gametas (D)', 'Surrogate (S)': 'Gestante substituta (S)'
  , 'Sperm donor (D)': 'Doador de sêmen (D)', 'Egg donor (D)': 'Doadora de óvulo (D)'
  , 'Add the parents first: the donor or surrogate is drawn beside them.': 'Adicione os pais primeiro: o doador ou a gestante substituta é desenhado ao lado deles.'
  , 'Assisted reproduction: click to add a gamete donor or a surrogate with a line of descent to this person, or drag to an existing person': 'Reprodução assistida: clique para adicionar um doador de gametas ou uma gestante substituta com linha de descendência até esta pessoa, ou arraste até uma pessoa existente'
  , 'Click to delete this donor / surrogate line': 'Clique para excluir esta linha do doador / gestante substituta'
  , 'Delete this donor / surrogate line of descent?': 'Excluir esta linha de descendência do doador / gestante substituta?'
  , 'Deleted a donor / surrogate line of descent': 'Linha de descendência do doador / gestante substituta excluída'
  , 'Hide this person\'s branch on the chart': 'Ocultar o ramo desta pessoa no heredograma'
  , 'Hide this person\'s branch': 'Ocultar o ramo desta pessoa', 'Show the hidden branch': 'Mostrar o ramo oculto'
  , 'Hidden branch: click to show it': 'Ramo oculto: clique para mostrar'
  , 'Show all hidden branches': 'Mostrar todos os ramos ocultos', 'No branch is hidden.': 'Nenhum ramo está oculto.'
  , 'Proband (P)': 'Probando (P)', 'Consultand (seeking counselling)': 'Consulente (busca aconselhamento)'
  , 'Twin zygosity unknown (?)': 'Zigosidade dos gêmeos desconhecida (?)'
  , 'Family history not available (?)': 'História familiar não disponível (?)'
  , 'Degree of relationship, if not obvious': 'Grau de parentesco, se não for óbvio', 'e.g. third cousins': 'ex.: primos em terceiro grau'
  , 'Sister': 'Irmã', 'Brother': 'Irmão', 'Sibling': 'Irmão(ã)', 'Not in contact with proband': 'Sem contato com o probando'
  , 'Proband': 'Probando', 'Placeholder node': 'Pessoa fictícia', 'Comments': 'Comentários'
  , 'Number of persons in this group': 'Número de pessoas neste grupo', 'Identifier(s)': 'Identificador(es)'
  , 'Known disorders': 'Condições conhecidas', '(common to all individuals in the group)': '(comuns a todas as pessoas do grupo)'
  , 'All individuals in the group are': 'Todas as pessoas do grupo estão', 'Consanguinity of this relationship': 'Consanguinidade nesta relação'
  , 'Automatic': 'Automático', 'Yes': 'Sim', 'No': 'Não', 'Separated': 'Separados'
  , 'Copy instructions to clipboard': 'Copiar instruções para a área de transferência'
  , 'Copy instructions and run them with your clinical notes in your institution\'s HIPAA/GDPR-compliant AI (or ensure data is de-identified), then paste the generated XML above.': 'Copie as instruções e use-as com suas anotações clínicas em uma IA aprovada pela sua instituição para dados de saúde (ou desidentifique os dados). Depois, cole o XML gerado acima.'
  , 'Select All': 'Selecionar tudo', 'Deselect All': 'Desmarcar tudo'
  , 'has multiple children. Please select which children are shared with this partner:': 'tem vários filhos. Selecione quais filhos são deste parceiro:'
  , 'Enter new file name:': 'Digite o novo nome do arquivo:'
  , 'No file loaded from Drive.\nEnter a name for the new file:': 'Nenhum arquivo carregado do Drive.\nDigite um nome para o novo arquivo:'
  , 'Overwrite file "': 'Substituir o arquivo "', '" on Google Drive?': '" no Google Drive?'
  , 'Supported browsers include ': 'Navegadores compatíveis incluem ', 'Suported browsers include ': 'Navegadores compatíveis incluem '
  , 'This PDF does not contain embedded Pedigree data.': 'Este PDF não contém dados de heredograma incorporados.'
  , 'Error importing file "': 'Erro ao importar o arquivo "', 'Error reading file "': 'Erro ao ler o arquivo "'
  , 'Error importing XML file: ': 'Erro ao importar arquivo XML: ', 'Error loading file from Drive: ': 'Erro ao carregar arquivo do Drive: '
  , 'No pedigree to save. Create or import a pedigree first.': 'Não há heredograma para salvar. Crie ou importe um primeiro.'
  , 'Error saving: ': 'Erro ao salvar: ', 'Error creating file: ': 'Erro ao criar arquivo: '
  , 'No XML files found in the configured folder.': 'Nenhum arquivo XML encontrado na pasta configurada.'
  , 'Executive': 'Executivo', 'Legal': 'Ofício', 'Letter': 'Carta', 'Tabloid': 'Tabloide'
  , 'Done': 'Concluído'
  , 'Copy instructions to clipboard': 'Copiar instruções para a área de transferência'
  , 'Download LLMInstructions.md to attach to your AI chat': 'Baixar LLMInstructions.md para anexar à conversa com a IA'
  , 'PED or LINKAGE (pre- or post- makeped)': 'PED ou LINKAGE (antes ou depois do makeped)'
  , 'GEDCOM': 'GEDCOM', 'BOADICEA': 'BOADICEA', 'GA4GH FHIR(JSON)': 'GA4GH FHIR (JSON)', 'Invitae/Progeny (XML)': 'Invitae/Progeny (XML)'
  , 'Date of birth': 'Data de nascimento', 'Date of death': 'Data do óbito'
  , 'Choose which information to display directly in the label box below individuals:': 'Escolha quais informações exibir diretamente no rótulo abaixo das pessoas:'
  , 'Diagnoses (Disorders)': 'Diagnósticos (condições)'
  , 'Display clinical diagnoses (e.g. Fabry disease, Down syndrome) on affected individuals.': 'Exibir diagnósticos clínicos (por exemplo, doença de Fabry, síndrome de Down) nas pessoas afetadas.'
  , 'Phenotypes (HPO Terms)': 'Fenótipos (termos HPO)'
  , 'Display Human Phenotype Ontology terms (e.g. Microcephaly, Seizures) on individuals.': 'Exibir termos da Ontologia do Fenótipo Humano (por exemplo, microcefalia, convulsões) nas pessoas.'
  , 'Candidate Genes': 'Genes candidatos', 'Display candidate genes (e.g. GLA, BRCA1) on individuals.': 'Exibir genes candidatos (por exemplo, GLA, BRCA1) nas pessoas.'
  , 'Comments (Notes)': 'Comentários (anotações)'
  , 'Display free-text clinical notes or testing status (e.g. untested) on individuals.': 'Exibir anotações clínicas em texto livre ou estado dos exames (por exemplo, não testado) nas pessoas.'
  , 'Include Category Indicators': 'Incluir indicadores de categoria'
  , 'Prefix entries with compact visual indicators (⬢ Diagnosis, ◈ Phenotype, ⧓ Gene, 🗎︎ Comment) for clarity.': 'Adicionar indicadores visuais compactos (⬢ diagnóstico, ◈ fenótipo, ⧓ gene, 🗎 comentário) para facilitar a leitura.'
  , "Choose how much of each individual's name to display on the pedigree chart.": 'Escolha quanto do nome de cada pessoa será exibido no heredograma.'
  , 'Name Display Format': 'Formato de exibição do nome', 'Full Name': 'Nome completo', 'First & Last Name': 'Nome e sobrenome'
  , 'First Name Only': 'Somente o primeiro nome', 'Hide Names': 'Ocultar nomes'
  , 'AI / LLM Assistant': 'Assistente de IA / LLM', 'Generate Pedigree XML from Clinical Notes': 'Gerar XML de heredograma a partir de anotações clínicas'
  , 'Copy LLM Instructions (.md)': 'Copiar instruções para LLM (.md)', 'Copied!': 'Copiado!'
  , 'Could not copy automatically. Please use the Download button instead.': 'Não foi possível copiar automaticamente. Use o botão Baixar.'
  , 'Download LLMInstructions.md': 'Baixar LLMInstructions.md'
  , 'Copy instructions and run them with your clinical notes in your institution\'s HIPAA/GDPR-compliant AI (or ensure data is de-identified), then paste the generated XML above.': 'Copie as instruções e use-as com suas anotações clínicas em uma IA aprovada pela sua instituição para dados de saúde (ou desidentifique os dados). Depois, cole o XML gerado acima.'
  , 'Loading list of templates...': 'Carregando lista de modelos...', 'Loading...': 'Carregando...'
  , 'There is no pedigree to export.': 'Não há heredograma para exportar.'
  , 'To edit: upload PDF to OPX.': 'Para editar: envie o PDF para o OPX.'
  , 'has multiple children. Please select which children are shared with this partner:': 'tem vários filhos. Selecione quais filhos são deste parceiro:'
  , 'Generate pedigree XML from clinical notes': 'Gerar heredograma XML de notas clínicas'
  , 'Use these instructions with de-identified notes in an institution-approved AI, then paste the XML above.': 'Use as instruções com dados desidentificados em uma IA aprovada pela instituição; depois, cole o XML acima.'
  , 'Disease / gene preset': 'Predefinição de doença / gene'
  , 'Custom / manual settings': 'Configuração manual / personalizada'
  , 'Suggested parameters:': 'Parâmetros sugeridos:'
  , 'Parameters:': 'Parâmetros:'
  , 'Apply parameters': 'Aplicar parâmetros'
  , 'Source:': 'Fonte:'
  , 'From prevalence…': 'Pela prevalência…'
  , 'Calculate carrier frequency from disease prevalence (Hardy-Weinberg / ACMG v4)': 'Calcular frequência de portadores a partir da prevalência da doença (Hardy-Weinberg / ACMG v4)'
  , 'Disease prevalence (1 in N, e.g. 40000 for 1 in 40,000):': 'Prevalência da doença (1 em N, ex.: 40000 para 1 em 40.000):'
  , 'By Hardy-Weinberg equilibrium (and ACMG/ClinGen population frequency guidelines), a recessive condition with prevalence 1 in D and penetrance P has carrier frequency ~ 2 / sqrt(D * P). Use "From prevalence…" to calculate it automatically.': 'Pelo equilíbrio de Hardy-Weinberg (e diretrizes de frequência populacional ACMG/ClinGen), uma condição recessiva com prevalência 1 em D e penetrância P tem frequência de portadores ~ 2 / √(D × P). Use "Pela prevalência…" para calculá-la automaticamente.'
  , 'Pre-fills inheritance mode, penetrance, age-specific curve or onset range, de novo rate and population carrier frequency from published clinical genetics databases (ClinGen CSpec, GeneReviews, ASK2ME, BOADICEA/CanRisk and Orphadata).': 'Preenche automaticamente o modo de herança, penetrância, curva por idade ou faixa de início, taxa de novo e frequência populacional de portadores a partir de bases de genética clínica publicadas (ClinGen CSpec, GeneReviews, ASK2ME, BOADICEA/CanRisk e Orphadata).'
  , 'Includes ACMG v4 / ClinGen archetypes for ultra-rare early-onset disorders where high penetrance and de novo rates follow the Whiffin/Ware population-frequency framework.': 'Inclui arquétipos ACMG v4 / ClinGen para doenças ultrarraras de início precoce, nas quais a alta penetrância e a taxa de novo seguem o modelo de frequência populacional de Whiffin/Ware.'
  , 'Hereditary cancer syndromes': 'Síndromes de câncer hereditário'
  , 'Cardiogenetics': 'Cardiogenética'
  , 'Neurogenetics & neuromuscular': 'Neurogenética e neuromuscular'
  , 'Connective tissue, skeletal & renal': 'Tecido conjuntivo, esquelético e renal'
  , 'Autosomal recessive & metabolic': 'Autossômicas recessivas e metabólicas'
  , 'X-linked & mitochondrial': 'Ligadas ao X e mitocondriais'
  , 'ACMG v4 / Rare disease archetypes': 'Arquétipos ACMG v4 / Doenças raras'
  , 'recorded as absent': 'registrado como ausente'
  , 'Live variant lookup card': 'Cartão de consulta de variantes ao vivo'
  , 'Click any genetic variant to fetch ClinVar classification, gold stars, gnomAD allele frequency, REVEL, CADD and AlphaMissense scores, with direct links to ClinVar, gnomAD, Franklin and UCSC.': 'Clique em qualquer variante genética para consultar classificação ClinVar, estrelas, frequência no gnomAD e escores REVEL, CADD e AlphaMissense, com links diretos para ClinVar, gnomAD, Franklin e UCSC.'
  , 'Extract results from report text & copy familial variants': 'Extrair resultados de laudos e copiar variantes familiares'
  , 'Paste lab report text to auto-fill gene, variant, zygosity and classification, or copy a variant from any relative in one click.': 'Cole o texto do laudo para preencher automaticamente gene, variante, zigosidade e classificação, ou copie uma variante de qualquer familiar em um clique.'
  , 'Absent (ruled-out) phenotypes': 'Fenótipos ausentes (descartados)'
  , 'Record both present and explicitly excluded HPO phenotypes ("no seizures"), preserved across XML, JSON, FHIR, search and the family summary.': 'Registre fenótipos HPO presentes e explicitamente ausentes ("sem convulsões"), preservados em XML, JSON, FHIR, busca e resumo familiar.'
  , 'Cascade testing disease catalog & ACMG v4 calculator': 'Catálogo de doenças no teste em cascata e calculadora ACMG v4'
  , 'Built-in clinical disease/gene presets auto-fill penetrance, inheritance mode and de novo rate, plus a Hardy–Weinberg prevalence-to-carrier-frequency converter.': 'Predefinições clínicas de doenças/genes preenchem penetrância, modo de herança e taxa de novo automaticamente, além da calculadora de frequência de portadores por Hardy-Weinberg.'
  , 'Installable mobile app (PWA)': 'Aplicativo instalável no celular (PWA)'
  , 'Install OPX directly on Android, iOS or desktop for full-screen offline access.': 'Instale o OPX diretamente no Android, iOS ou computador para acesso offline em tela cheia.'
  , 'Descendants on grouped symbols': 'Descendentes em símbolos agrupados'
  , 'Numbered and "n" sibling group symbols can now have partners, parents and descendants.': 'Símbolos de grupo numerados e com "n" agora podem ter parceiros, pais e descendentes.'
  , 'Focus mode': 'Modo foco'
  , 'Focus:': 'Foco:'
  , 'Focused person': 'Pessoa em foco'
  , 'Focus on this person': 'Focar nesta pessoa'
  , 'Exit focus mode': 'Sair do modo foco'
  , 'Up to 1° degree': 'Até 1° grau'
  , 'Up to 2° degree': 'Até 2° grau'
  , 'Up to 3° degree': 'Até 3° grau'
  , 'Up to 4° degree': 'Até 4° grau'
  , 'Up to 5° degree': 'Até 5° grau'
  , 'hidden': 'oculto'
  , 'person hidden': 'pessoa oculta'
  , 'people hidden': 'pessoas ocultas'
  , 'all visible': 'todos visíveis'
  , 'Not found in ClinVar': 'Não encontrada no ClinVar'
  , 'Apply HGVS data to test': 'Aplicar dados HGVS ao teste'
  , 'Damaging': 'Deletério'
  , 'Tolerated': 'Tolerado'
  , 'Prob. damaging': 'Prov. deletério'
  , 'Poss. damaging': 'Poss. deletério'
  , 'SNV-only predictors (indel)': 'Preditores apenas para SNVs (indel)'
  , 'Category': 'Modalidade'
  , 'Karyotype': 'Cariótipo'
  , 'CNV': 'CNV'
  , 'Repeat expansion': 'Expansão de repetições'
  , 'Repeat': 'Repetição'
  , 'repeats': 'repetições'
  , 'Mosaic': 'Mosaico'
  , 'Normal karyotype': 'Cariótipo normal'
  , 'Abnormal (unbalanced / aneuploidy)': 'Alterado (desbalanceado / aneuploidia)'
  , 'Balanced rearrangement (carrier)': 'Rearranjo balanceado (portador)'
  , 'Polymorphism / heteromorphism': 'Polimorfismo / heteromorfismo'
  , 'Normal (no pathogenic CNV)': 'Normal (sem CNV patogênica)'
  , 'Full mutation / pathogenic expansion': 'Mutação completa / expansão patogênica'
  , 'Premutation / reduced penetrance': 'Pré-mutação / penetrância reduzida'
  , 'Intermediate (gray zone)': 'Intermediário (zona cinzenta)'
  , 'Normal range': 'Faixa normal'
  , 'e.g. 46,XX or 47,XY,+21': 'ex.: 46,XX ou 47,XY,+21'
  , 'Method': 'Método'
  , 'e.g. G-banding, FISH': 'ex.: Banda G, FISH'
  , 'ROH / UPD': 'ROH / UPD'
  , 'Region / ISCN': 'Região / ISCN'
  , 'Copy number': 'Número de cópias'
  , 'Copy number / size': 'Cópias / tamanho'
  , 'x3 (duplication)': 'x3 (duplicação)'
  , 'Size': 'Tamanho'
  , 'e.g. 2.5 Mb': 'ex.: 2.5 Mb'
  , 'Gene / locus': 'Gene / locus'
  , 'e.g. FMR1, HTT, DMPK': 'ex.: FMR1, HTT, DMPK'
  , 'Repeat motif': 'Motivo de repetição'
  , 'e.g. CGG, CAG': 'ex.: CGG, CAG'
  , 'Alleles (repeats)': 'Alelos (repetições)'
  , 'Reference ranges': 'Faixas de referência'
  , 'Fragile X syndrome': 'Síndrome do X Frágil'
  , 'FRAXE intellectual disability': 'Deficiência intelectual FRAXE'
  , 'Huntington disease': 'Doença de Huntington'
  , 'Myotonic dystrophy type 1': 'Distrofia miotônica tipo 1 (Steinert)'
  , 'Myotonic dystrophy type 2': 'Distrofia miotônica tipo 2'
  , 'FTD / ALS (C9orf72)': 'DFT / ELA (C9orf72)'
  , 'Friedreich ataxia (AR)': 'Ataxia de Friedreich (AR)'
  , 'Spinocerebellar ataxia 1 (SCA1)': 'Ataxia espinocerebelar 1 (SCA1)'
  , 'Spinocerebellar ataxia 2 (SCA2)': 'Ataxia espinocerebelar 2 (SCA2)'
  , 'Machado-Joseph disease (SCA3)': 'Doença de Machado-Joseph (SCA3)'
  , 'Spinocerebellar ataxia 6 (SCA6)': 'Ataxia espinocerebelar 6 (SCA6)'
  , 'Spinocerebellar ataxia 7 (SCA7)': 'Ataxia espinocerebelar 7 (SCA7)'
  , 'Spinocerebellar ataxia 17 (SCA17)': 'Ataxia espinocerebelar 17 (SCA17)'
  , 'Spinal and bulbar muscular atrophy': 'Atrofia muscular espinobulbar (Kennedy)'
  , 'Oculopharyngeal muscular dystrophy': 'Distrofia muscular oculofaríngea'
  , 'Apply': 'Aplicar'
  , 'Open clinical reference & external databases': 'Abrir referência clínica e bases externas'
  , 'Paste the result as written in the report or medical record': 'Cole o resultado como está no laudo ou no prontuário'
  , 'No genetic test recognised. Check the text (e.g. BRCA1 c.68_69del, 47,XY,+21, del 22q11.21, FMR1 29/85 CGG).': 'Nenhum teste genético reconhecido. Confira o texto (ex.: BRCA1 c.68_69del, 47,XY,+21, del 22q11.21, FMR1 29/85 CGG).'
  , 'onset': 'início'
  // Test type options and the fields that adapt to them
  , 'Chromosomal microarray (CMA / SNP-array)': 'Microarray cromossômico (CGH / SNP-array)'
  , 'CNV / Dosage (MLPA / qPCR)': 'CNV / Dosagem (MLPA / qPCR)'
  , 'Repeat expansion (STR / RP-PCR)': 'Expansão de repetições (STR / RP-PCR)'
  , 'Southern blot': 'Southern blot'
  , 'Paste report text: SNV (BRCA1 c.68_69del), mtDNA (MT-TL1 m.3243A>G 65%), karyotype (47,XY,+21), array (arr 22q11.21x1) or repeat (FMR1 29/85 CGG)…': 'Cole o texto do laudo: SNV (BRCA1 c.68_69del), mtDNA (MT-TL1 m.3243A>G 65%), cariótipo (47,XY,+21), array (arr 22q11.21x1) ou repetição (FMR1 29/85 CGG)…'
  , 'Gene / locus (optional)': 'Gene / locus (opcional)'
  , 'Optional, e.g. SRY': 'Opcional, ex.: SRY'
  , 'Karyotype (ISCN)': 'Cariótipo (ISCN)'
  , 'Banding / method': 'Bandeamento / método'
  , 'Cell count': 'Contagem de células'
  , 'e.g. 20 metaphases or mos [10]/[20]': 'ex.: 20 metáfases ou mos [10]/[20]'
  , 'Gene(s) (optional)': 'Gene(s) (opcional)'
  , 'Optional, e.g. TBX1': 'Opcional, ex.: TBX1'
  , 'Array (ISCN / region)': 'Array (ISCN / região)'
  , 'e.g. arr[GRCh38] 22q11.21(18912231_21465672)x1': 'ex.: arr[GRCh38] 22q11.21(18912231_21465672)x1'
  , 'Size / cytoband': 'Tamanho / citobanda'
  , 'e.g. 2.5 Mb del': 'ex.: 2,5 Mb del'
  , 'Copy number / zygosity': 'Nº de cópias / zigosidade'
  , 'Gene / region': 'Gene / região'
  , 'e.g. DMD, SMN1, PMP22': 'ex.: DMD, SMN1, PMP22'
  , 'CNV (ISCN / exons)': 'CNV (ISCN / éxons)'
  , 'e.g. del ex45-50 or del 22q11.21': 'ex.: del ex45-50 ou del 22q11.21'
  , 'Size / method': 'Tamanho / método'
  , 'e.g. MLPA, 150 kb': 'ex.: MLPA, 150 kb'
  , 'e.g. 29 / 85 or 30 / >200': 'ex.: 29 / 85 ou 30 / >200'
  , 'e.g. CGG, CAG, GGGGCC': 'ex.: CGG, CAG, GGGGCC'
  , 'Zygosity / methylation': 'Zigosidade / metilação'
  , 'e.g. Heterozygous, Methylated': 'ex.: Heterozigoto, Metilado'
  , 'e.g. FMR1, DMPK, D4Z4': 'ex.: FMR1, DMPK, D4Z4'
  , 'Fragment / alleles': 'Fragmento / alelos'
  , 'e.g. >200 rep. (5.2 kb) or 4qA 22 kb': 'ex.: >200 rep. (5,2 kb) ou 4qA 22 kb'
  , 'Probe / enzyme / motif': 'Sonda / enzima / motivo'
  , 'e.g. EcoRI/EagI, CGG, p13E-11': 'ex.: EcoRI/EagI, CGG, p13E-11'
  , 'Methylation / mosaicism': 'Metilação / mosaicismo'
  , 'e.g. Methylated, Mosaic': 'ex.: Metilado, Mosaico'
  , 'Mitochondrial gene': 'Gene mitocondrial'
  , 'e.g. MT-TL1, MT-ND4': 'ex.: MT-TL1, MT-ND4'
  , 'Variant (HGVS m.)': 'Variante (HGVS m.)'
  , 'e.g. m.3243A>G': 'ex.: m.3243A>G'
  , 'Protein / tRNA': 'Proteína / tRNA'
  , 'e.g. tRNA-Leu or p.Arg340His': 'ex.: tRNA-Leu ou p.Arg340His'
  , 'Heteroplasmy': 'Heteroplasmia'
  , 'e.g. 65% (blood) or Homoplasmy': 'ex.: 65% (sangue) ou Homoplasmia'
  , 'Homoplasmy (100%)': 'Homoplasmia (100%)'
  , '20 metaphases': '20 metáfases', '30 metaphases': '30 metáfases', '50 metaphases': '50 metáfases'
  , '100 interphase nuclei (FISH)': '100 núcleos interfásicos (FISH)'
  , 'Methylated': 'Metilado', 'Partially methylated': 'Parcialmente metilado', 'Unmethylated': 'Não metilado'
  , 'x1 (heterozygous deletion)': 'x1 (deleção heterozigótica)'
  , 'x0 (homozygous deletion)': 'x0 (deleção homozigótica)'
  , 'x4+ (triplication / amp)': 'x4+ (triplicação / amplificação)'
  , 'x2 (ROH / UPD)': 'x2 (ROH / UPD)'
  , 'Facioscapulohumeral dystrophy (FSHD1)': 'Distrofia facioescapuloumeral (FSHD1)'
  // 3-option Test type & dynamic labels
  , 'Molecular / Sequencing (Full gene, Panel, Exome)': 'Molecular / Sequenciamento (Gene completo, Painel, Exoma)'
  , 'Targeted (Known familial variant)': 'Direcionado (Variante familiar conhecida)'
  , 'Cytogenetics / Microarray (ISCN)': 'Citogenética / Microarray (ISCN)'
  , 'ISCN': 'ISCN'
  , 'e.g. BRCA1, FMR1, HTT': 'ex.: BRCA1, FMR1, HTT'
  , 'Variant (HGVS c. / g.)': 'Variante (HGVS c. / g.)'
  , 'e.g. c.181T>G, c.123_456del, c.52CAG': 'ex.: c.181T>G, c.123_456del, c.52CAG'
  , 'Optional for intronic, CNV & repeats': 'Opcional para variantes intrônicas, CNVs e repeats'
  , 'ISCN Result': 'Resultado ISCN'
  , 'e.g. 46,XX or arr[GRCh38] 22q11.21(...)x1': 'ex.: 46,XX ou arr[GRCh38] 22q11.21(...)x1'
  , 'Size / Resolution (optional)': 'Tamanho / Resolução (opcional)'
  , 'e.g., 2.5 Mb, 550 bphs, GRCh38': 'ex.: 2,5 Mb, 550 bphs, GRCh38'
  , 'Metaphases / State': 'Metáfases / Estado'
  , 'e.g. 20 metaphases, Non-mosaic, Mosaic': 'ex.: 20 metáfases, Não-mosaico, Mosaico'
  , 'Non-mosaic': 'Não-mosaico'
  , 'Balanced carrier': 'Portador balanceado'
  , 'Open ClinGen / DECIPHER for this region': 'Abrir ClinGen / DECIPHER para esta região'
  , 'Normal': 'Normal'
  , 'Molecular / Gene-level (HGVS)': 'Molecular / Nível gênico (HGVS)'
  , 'Method / Assay (optional)': 'Método / Ensaio (opcional)'
  , 'e.g., WGS, WES, Panel, MLPA, TP-PCR, G-banding': 'ex.: WGS, WES, Painel, MLPA, TP-PCR, Banda G'
  , 'Reference Transcript (optional)': 'Transcrito de referência (opcional)'
  , 'e.g., NM_000492.4': 'ex.: NM_000492.4'
  , 'Gene panel': 'Painel gênico'
  , 'Sanger sequencing': 'Sequenciamento de Sanger'
  // Integrated ISCN lookup & chromosomal sex discordance warnings
  , 'Look up ISCN region, ClinGen dosage sensitivity & syndromes': 'Consultar região ISCN, sensibilidade à dosagem ClinGen e síndromes'
  , 'Looking up ISCN, ClinGen & UCSC…': 'Consultando ISCN, ClinGen e UCSC…'
  , 'Could not reach ClinGen / UCSC. Check your internet connection or use the links below.': 'Não foi possível acessar ClinGen / UCSC. Verifique a conexão ou use os links abaixo.'
  , 'Unrecognized ISCN region. Use the external links below to search ClinGen or DECIPHER.': 'Região ISCN não reconhecida. Use os links abaixo para pesquisar no ClinGen ou DECIPHER.'
  , 'Coordinates': 'Coordenadas'
  , 'Size / state': 'Tamanho / estado'
  , 'ClinGen region': 'Região ClinGen'
  , 'Dosage genes': 'Genes sensíveis à dosagem'
  , 'Coding genes': 'Genes codificadores'
  , 'Clinical note': 'Nota clínica'
  , 'Apply ISCN data to test': 'Aplicar dados ISCN ao teste'
  , 'Normal constitutional chromosomal result': 'Resultado cromossômico constitucional normal'
  , 'Balanced chromosomal rearrangement (carrier)': 'Rearranjo cromossômico balanceado (portador)'
  , 'Benign chromosomal heteromorphism': 'Heteromorfismo cromossômico benigno'
  , 'Chromosomal aneuploidy (Pathogenic)': 'Aneuploidia cromossômica (Patogênica)'
  , 'Copy-number gain': 'Ganho de número de cópias'
  , 'Copy-number loss': 'Perda de número de cópias'
  , 'Chromosomal region': 'Região cromossômica'
  , 'Copy-neutral region of homozygosity (ROH / AOH)': 'Região de homozigosidade com número neutro de cópias (ROH / AOH)'
  , 'Trisomy 21 (Down syndrome)': 'Trissomia 21 (Síndrome de Down)'
  , 'Trisomy 18 (Edwards syndrome)': 'Trissomia 18 (Síndrome de Edwards)'
  , 'Trisomy 13 (Patau syndrome)': 'Trissomia 13 (Síndrome de Patau)'
  , 'Trisomy 8 (Warkany syndrome 2)': 'Trissomia 8 (Síndrome de Warkany 2)'
  , 'Monosomy X / Turner syndrome': 'Monossomia do X / Síndrome de Turner'
  , 'Klinefelter syndrome (47,XXY / variant)': 'Síndrome de Klinefelter (47,XXY / variante)'
  , 'Trisomy X (47,XXX)': 'Trissomia do X (47,XXX)'
  , '47,XYY syndrome': 'Síndrome 47,XYY'
  , 'Common pericentric inversion (benign heteromorphism)': 'Inversão pericêntrica comum (heteromorfismo benigno)'
  , 'Chromosomal sex mismatch:': 'Discordância de sexo cromossômico:'
  , 'Chromosomal sex alert:': 'Alerta de sexo cromossômico:'
  , 'with Y chromosome': 'com cromossomo Y'
  , 'no Y chromosome': 'sem cromossomo Y'
  , 'in individual recorded as': 'em indivíduo registrado como'
  , 'male': 'masculino'
  , 'female': 'feminino'
  , 'AMAB (assigned male at birth)': 'AMAB (sexo biológico masculino ao nascer)'
  , 'AFAB (assigned female at birth)': 'AFAB (sexo biológico feminino ao nascer)'
  , 'Check for entry error, AMAB status, or 46,XY DSD.': 'Verifique possível erro de preenchimento, sexo ao nascer (AMAB) ou DDS 46,XY.'
  , 'Check for entry error, AFAB status, or 46,XX DSD.': 'Verifique possível erro de preenchimento, sexo ao nascer (AFAB) ou DDS 46,XX.'
  , 'mixed XX/XY cell lines in': 'linhagens celulares mistas XX/XY em'
  , 'Verify chimerism/mosaicism or sex assigned at birth.': 'Verifique quimerismo/mosaicismo ou sexo designado ao nascer.'
  , 'Variants': 'Variantes'
  , 'HGVS (c.1205G>A)': 'HGVS (c.1205G>A)'
  , 'Short protein (W402X)': 'Proteína curta (W402X)'
  , 'Choose whether coding variants on the chart use standard HGVS (c.1205G>A) or short 1-letter protein notation (W402X) when a protein change is recorded.': 'Escolha se as variantes codificadoras no heredograma usam HGVS padrão (c.1205G>A) ou notação curta de proteína com 1 letra (W402X) quando a proteína estiver preenchida.'
  , 'e.g. c.181T>G, c.123_456del, 60/35': 'ex.: c.181T>G, c.123_456del, 60/35'
  // Dynamic PDF symbol legend
  , 'Include symbol legend (key of symbols used in this pedigree)': 'Incluir legenda de símbolos (explicação dos símbolos usados neste heredograma)'
  , 'Symbols': 'Símbolos'
  , 'Sex unknown': 'Sexo desconhecido'
  , 'Consultand': 'Consultando(a)'
  , 'Pregnancy': 'Gestação'
  , 'Termination of pregnancy': 'Interrupção da gestação'
  , 'Stillbirth (SB)': 'Natimorto (SB)'
  , 'Multiple individuals': 'Múltiplos indivíduos'
  , 'Consanguinity': 'Consanguinidade'
  , 'Separated / divorced': 'Separados / divorciados'
  , 'Lost contact': 'Sem contato'
  , 'Monozygotic twins': 'Gêmeos monozigóticos'
  , 'Dizygotic twins': 'Gêmeos dizigóticos'
  , 'Twins (unknown zygosity)': 'Gêmeos (zigosidade desconhecida)'
  , 'No children by choice': 'Sem filhos por opção'
  , 'Infertility': 'Infertilidade'
  , 'Gestational carrier (S)': 'Gestante de substituição (S)'
  , 'Unknown family history': 'História familiar desconhecida'
  // What's new in 1.9
  , 'Cytogenetics, ISCN lookup & STR / mtDNA tests': 'Citogenética, consulta ISCN e testes de STR / mtDNA'
  , 'Record karyotype, microarray, CNV, STR repeat sizes and mtDNA heteroplasmy, with integrated ISCN region lookup (ClinGen, UCSC, Ensembl) and chromosomal sex discordance alerts.': 'Registre cariótipo, microarray, CNV, repetições STR e heteroplasmia de mtDNA, com consulta integrada de regiões ISCN (ClinGen, UCSC, Ensembl) e alerta de discordância de sexo cromossômico.'
  , 'Variant grouping, short protein & italic genes': 'Agrupamento de variantes, proteína curta e genes em itálico'
  , 'Variants in the same gene group onto one line (variant 1 / variant 2), with optional 1-letter protein notation (W402X), compact STR alleles (ATXN3 60/35), summarized negative panels and italicized HGNC symbols.': 'Variantes no mesmo gene são agrupadas em uma linha (variante 1 / variante 2), com opção de proteína em 1 letra (W402X), alelos STR compactos (ATXN3 60/35), resumo de painéis negativos e genes HGNC em itálico.'
  , 'Cancer highlighting & separate Cancers legend': 'Destaque de cânceres e legenda separada de Cânceres'
  , 'Switch chart colours and legend between All diagnoses, Cancers only or Hide while keeping diagnoses visible under symbols, or group cancers into a dedicated Cancers legend.': 'Alterne cores e legenda entre Todos os diagnósticos, Apenas cânceres ou Ocultar mantendo diagnósticos abaixo dos símbolos, ou agrupe cânceres em uma legenda própria.'
  , 'Ancestry suggestions from biological ancestors': 'Sugestão de ancestralidade a partir de ancestrais'
  , 'One-click suggestions in the person menu offer to import ancestral background recorded on parents, grandparents or earlier biological ancestors.': 'Sugestões em um clique no menu da pessoa permitem importar a ancestralidade registrada nos pais, avós ou ancestrais biológicos anteriores.'
  , 'GA4GH Pedigree (FHIR R4) & CanRisk checklist': 'GA4GH Pedigree (FHIR R4) e checklist do CanRisk'
  , 'HL7 FHIR R4 compliant GA4GH Pedigree export and round-trip import preserving MONDO/OMIM/HPO codes, genetic tests and family structure, plus a pre-export readiness checklist for CanRisk.': 'Exportação e reimportação GA4GH Pedigree compatível com HL7 FHIR R4 preservando códigos MONDO/OMIM/HPO, testes genéticos e estrutura familiar, além de checklist pré-exportação no CanRisk.'
  , 'Dynamic PDF symbol legend & cleaner layout': 'Legenda dinâmica de símbolos no PDF e layout mais limpo'
  , 'Optional PDF symbol key explaining only the pedigree symbols used in the chart, alongside fewer relationship line crossings and clearer label backdrops.': 'Legenda opcional no PDF explicando apenas os símbolos utilizados no heredograma, além de menos cruzamentos de linhas e rótulos mais legíveis.'
  // What's new in 1.10
  , 'MONDO search in the legend': 'Busca no MONDO pela legenda'
  , 'Select a diagnosis, search by name or synonym and choose a suggested MONDO term.': 'Selecione um diagnóstico, busque por nome ou sinônimo e escolha um dos termos MONDO sugeridos.'
  , 'Hover over a relative and press V to review findings for a MONDO diagnosis. Mark each as present, absent or not assessed.': 'Passe o mouse sobre um familiar e pressione V para revisar os achados de um diagnóstico MONDO. Marque cada um como presente, ausente ou não avaliado.'
  , 'Recessive inheritance and consanguinity': 'Herança recessiva e consanguinidade'
  , 'Recessive risk calculations now count both copies when related parents pass on the same variant. Wright’s F appears as a percentage.': 'O cálculo de risco recessivo agora conta as duas cópias quando pais consanguíneos transmitem a mesma variante. O F de Wright aparece em porcentagem.'
  , 'Cascade testing settings': 'Configurações do teste em cascata'
  , 'Linking a diagnosis to MONDO keeps your settings for each inheritance mode.': 'Ao vincular um diagnóstico ao MONDO, você mantém os parâmetros de cada modo de herança.'
  , 'HPO names offline': 'Nomes dos termos HPO offline'
  , 'HPO names saved in XML remain available when you reopen the file offline.': 'Os nomes dos termos HPO salvos no XML continuam disponíveis quando você reabre o arquivo sem internet.'
  , 'FHIR and CanRisk exports': 'Exportações FHIR e CanRisk'
  , 'FHIR preserves the transcript and test method. CanRisk flags missing information on Ashkenazi Jewish ancestry.': 'O FHIR preserva o transcrito e o método do teste. O CanRisk avisa quando faltam dados sobre ancestralidade judaica asquenaze.'
  // X-linked female fitness / cellular interference
  , 'Reproductive fitness in heterozygous females (%)': 'Fitness reprodutiva em mulheres heterozigotas (%)'
  , 'Relative reproductive fitness of heterozygous females compared with the general population (100% = normal fitness, classical Haldane equilibrium with maternal origin weight 50%).': 'Fitness reprodutiva relativa das mulheres heterozigotas em comparação com a população geral (100% = fitness normal, equilíbrio clássico de Haldane com peso de origem materna de 50%).'
  , 'Lower this in X-linked dominant disorders with selection against affected females: in female-limited cellular interference (e.g. PCDH19, where hemizygous males are spared), low female fitness shifts inheritance risk from the mother to an asymptomatic transmitting father; when hemizygous males also do not reproduce (e.g. MECP2 / Rett syndrome), most cases are de novo.': 'Reduza este valor em doenças dominantes ligadas ao X com seleção contra mulheres afetadas: na interferência celular restrita ao sexo feminino (ex.: PCDH19, em que homens hemizigotos são poupados), a baixa fitness feminina desloca o risco de transmissão da mãe para o pai assintomático transmissor; quando homens hemizigotos tampouco se reproduzem (ex.: MECP2 / síndrome de Rett), a maioria dos casos é de novo.'
  , 'XLD model assumes normal female fitness (100%): selection against heterozygous females is not applied': 'O modelo XLD assume fitness feminina normal (100%): seleção contra mulheres heterozigotas não está aplicada'
  , 'With female fitness at 100%, a carrier female always has a 50% prior of maternal inheritance, and de novo rates at or above 1/(2 + k) (33.3% when k = 1) set paternal transmission to 0%.': 'Com fitness feminina em 100%, uma mulher portadora sempre tem probabilidade a priori de 50% de herança materna, e taxas de novo iguais ou superiores a 1/(2 + k) (33,3% quando k = 1) zeram a transmissão paterna.'
  , 'In female-limited X-linked disorders with cellular interference (such as PCDH19, where hemizygous males are spared and affected heterozygous females have reduced fitness), an asymptomatic father is much more likely to be the transmitting carrier than an asymptomatic mother. In severe male-lethal XLD disorders (such as MECP2 / Rett syndrome), reduced female fitness lowers maternal carrier risk well below 50%. Lower "Reproductive fitness in heterozygous females (%)" in "Model and evidence" or select the disease preset.': 'Em doenças ligadas ao X limitadas ao sexo feminino por interferência celular (como PCDH19, em que homens hemizigotos são poupados e mulheres heterozigotas afetadas têm fitness reduzida), um pai assintomático tem chance muito maior de ser o portador transmissor do que uma mãe assintomática. Em doenças XLD graves letais em homens (como MECP2 / síndrome de Rett), a fitness feminina reduzida diminui o risco materno para muito abaixo de 50%. Reduza "Fitness reprodutiva em mulheres heterozigotas (%)" em "Modelo e evidências" ou selecione a predefinição da doença.'
  , 'Set female fitness…': 'Ajustar fitness feminina…'
  , 'female fitness': 'fitness feminina'
  , 'Hemizygous: typically unaffected (transmitting male)': 'Hemizigoto: geralmente não afetado (homem transmissor)'
  , 'Heterozygous: at risk': 'Heterozigota: em risco'
  // Google Drive GIS + Picker integration
  , 'Open from Google Drive': 'Abrir do Google Drive'
  , 'Open from Google Drive (Picker)': 'Abrir do Google Drive (Picker)'
  , 'Save to Google Drive': 'Salvar no Google Drive'
  , 'Save current file': 'Salvar arquivo aberto'
  , 'Save as new in Drive': 'Salvar como novo no Drive'
  , 'Rename in Drive': 'Renomear no Drive'
  , 'Configure Google Drive': 'Configurar Google Drive'
  , 'Google Drive configuration': 'Configuração do Google Drive'
  , 'Save settings': 'Salvar configurações'
  , 'Clear credentials': 'Limpar credenciais'
  , 'Sign out': 'Sair da sessão'
  , 'Choose folder in Drive…': 'Escolher pasta no Drive…'
  , 'Clear folder': 'Limpar pasta'
  , 'Save to Drive': 'Salvar no Drive'
  , 'My Drive (root)': 'Meu Drive (raiz)'
  , 'My Drive': 'Meu Drive'
  , 'Shared with me': 'Compartilhados comigo'
  , 'Shared drives': 'Drives compartilhados'
  , 'Destination folder:': 'Pasta de destino:'
  , 'File name:': 'Nome do arquivo:'
  , 'Configured': 'Configurado'
  , 'Not configured': 'Não configurado'
  , 'Signed in': 'Conectado'
  , 'Not signed in': 'Não conectado'
  , 'Active file:': 'Arquivo aberto:'
  , 'No Drive file open': 'Nenhum arquivo do Drive aberto'
  , 'Session:': 'Sessão:'
  , 'Status:': 'Status:'
  , 'Quick actions': 'Ações rápidas'
  , 'OAuth Client ID': 'Client ID (OAuth)'
  , 'API Key': 'API Key'
  , 'App ID / Project Number (optional)': 'App ID / Nº do Projeto (opcional)'
  , 'Auto-detected from Client ID': 'Detectado automaticamente do Client ID'
  , 'Settings stay in this browser. OPX requests drive.file for files you select or create and drive.install for the Open with menu. Your browser connects directly to Google without a client secret.': 'As configurações ficam neste navegador. O OPX solicita drive.file para arquivos que você selecionar ou criar e drive.install para o menu Abrir com. O navegador se conecta diretamente ao Google sem usar um segredo de cliente.'
  , 'To open or save files, allow OPX to access the Google Drive files you select.': 'Para abrir ou salvar arquivos, permita que o OPX acesse os arquivos que você selecionar no Google Drive.'
  , 'Settings saved locally in this browser.': 'Configurações salvas localmente neste navegador.'
  , 'Credentials cleared from this browser.': 'Credenciais removidas deste navegador.'
  , 'Please enter both Client ID and API Key.': 'Informe o Client ID e a API Key.'
  , 'Signed out from Google Drive.': 'Sessão do Google Drive encerrada.'
  , 'Google Drive is not configured yet. Open Configure Google Drive to enter your Client ID and API Key.': 'O Google Drive ainda não está configurado. Abra Configurar Google Drive para informar seu Client ID e API Key.'
  , 'Your Google Drive session has expired. Click Save to Google Drive to sign in again and save your changes.': 'Sua sessão do Google Drive expirou. Clique em Salvar no Google Drive para autenticar novamente e salvar suas alterações.'
  , 'Your Google Drive session has expired. Click Save to Google Drive to sign in again.': 'Sua sessão do Google Drive expirou. Clique em Salvar no Google Drive para autenticar novamente.'
  , 'The Google sign-in popup was blocked by the browser. Allow popups for this site and try again.': 'O pop-up de login do Google foi bloqueado pelo navegador. Permita pop-ups para este site e tente novamente.'
  , 'PDF imported from Drive. Use "Save as new in Drive" to save changes as XML.': 'PDF importado do Drive. Use "Salvar como novo no Drive" para salvar alterações como XML.'
  , 'Invalid pedigree JSON file.': 'Arquivo JSON de heredograma inválido.'
  , 'Error loading the graph': 'Erro ao carregar o heredograma'
  , 'JSON imported from Drive. Use "Save as new in Drive" to save changes as XML.': 'JSON importado do Drive. Use "Salvar como novo no Drive" para salvar alterações como XML.'
  , 'Select a pedigree file from Google Drive': 'Selecione um arquivo de heredograma no Google Drive'
  , 'Select a destination folder in Google Drive': 'Selecione uma pasta de destino no Google Drive'
  , 'Please enter a file name.': 'Informe um nome para o arquivo.'
  , 'Enter a name for the new file:': 'Digite um nome para o novo arquivo:'
  , 'Error opening Google Picker: ': 'Erro ao abrir o Google Picker: '
  , 'Error saving file to Drive: ': 'Erro ao salvar arquivo no Drive: '
  , 'Saving to Drive…': 'Salvando no Drive…'
  , 'Maintained by ': 'Mantido por '
  , 'Privacy': 'Privacidade'
  , 'Terms': 'Termos'
  , 'Open file from Google Drive': 'Abrir arquivo do Google Drive'
  , 'Continue with Google Drive': 'Continuar com Google Drive'
  , 'Google Drive requested to open a pedigree file in Open Pedigree X. Click below to sign in and load it directly in your browser.': 'O Google Drive solicitou abrir um arquivo de heredograma no Open Pedigree X. Clique abaixo para fazer login e carregá-lo diretamente no navegador.'
  , 'Loading file from Google Drive…': 'Carregando arquivo do Google Drive…'
  , 'Google Drive folder selected for saving': 'Pasta do Google Drive selecionada para salvar'
  , 'Google Drive integration is not enabled on this host.': 'A integração com o Google Drive não está ativada neste endereço.'
};

export function getLanguage() {
  var pageLanguage = document.documentElement.getAttribute('lang') || 'en';
  return pageLanguage.toLowerCase().indexOf('pt') === 0 ? 'pt-BR' : 'en';
}

/** Portuguese text for a key whatever the page language (for documents written in Portuguese) */
export function toPortuguese(text) {
  return (text && translations[text]) || text;
}

export function translate(text) {
  if (getLanguage() !== 'pt-BR' || !text) return text;
  var exact = translations[text];
  if (exact) return exact;
  // Translate known fragments in interpolated messages. Use exact matches only for
  // labels such as "Consultand", which also occurs inside "Consultando(a)".
  return Object.keys(translations).filter(function (key) {
    return key.length > 8 && text.indexOf(key) !== -1 && translations[key].indexOf(key) === -1;
  })
    .reduce(function (result, key) { return result.split(key).join(translations[key]); }, text);
}

// Text typed by the user (pedigree header, chart notes) is marked data-no-translate
var isUserText = function (el) {
  return !!(el && el.closest && el.closest('[data-no-translate]'));
};

function translateNode(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    if (isUserText(node.parentElement)) return;
    var translated = translate(node.nodeValue);
    if (translated !== node.nodeValue) node.nodeValue = translated;
    return;
  }
  if (node.nodeType !== 1 && node.nodeType !== 9) return;
  if (node.nodeType === 1 && node.hasAttribute('data-no-translate')) return;
  if (node.nodeType === 1) {
    // "value" is visible text only on buttons; on radios, checkboxes, options and text fields it
    // is data (e.g. "alive", "Left", "Positive test") and must never be translated
    var valueIsText = node.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(node.getAttribute('type') || '');
    ['title', 'aria-label', 'placeholder', 'value'].forEach(function (attribute) {
      if (attribute === 'value' && !valueIsText) {
        return;
      }
      if (node.hasAttribute(attribute)) {
        var value = node.getAttribute(attribute);
        var translatedValue = translate(value);
        if (translatedValue !== value) node.setAttribute(attribute, translatedValue);
      }
    });
  }
  Array.prototype.slice.call(node.childNodes || []).forEach(translateNode);
}

export function observeTranslations(root) {
  if (!root || getLanguage() !== 'pt-BR' || typeof MutationObserver === 'undefined') return;
  translateNode(root);
  var observer = new MutationObserver(function (records) {
    records.forEach(function (record) {
      if (record.type === 'childList') Array.prototype.slice.call(record.addedNodes).forEach(translateNode);
      else if (record.type === 'characterData') translateNode(record.target);
      else if (record.type === 'attributes') translateNode(record.target);
    });
  });
  observer.observe(root, { childList: true, characterData: true, attributes: true, subtree: true, attributeFilter: ['title', 'aria-label', 'placeholder', 'value'] });
}

export function installNativeDialogTranslations() {
  if (getLanguage() !== 'pt-BR') return;
  var originalAlert = window.alert;
  var originalConfirm = window.confirm;
  var originalPrompt = window.prompt;
  window.alert = function (message) { return originalAlert.call(window, translate(String(message))); };
  window.confirm = function (message) { return originalConfirm.call(window, translate(String(message))); };
  window.prompt = function (message, defaultValue) { return originalPrompt.call(window, translate(String(message)), defaultValue); };
}
