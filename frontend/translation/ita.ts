import { Translation } from './type';

const t: Translation = {
  home: {
    title: 'DAVE',
    subtitle: {
      document: 'Document ',
      annotation: 'Annotation',
      validation: 'Validation',
      exploration: 'Exploration',
    },
    buttons: {
      seeAllDocuments: 'Vedi tutti i documenti',
      uploadAnnotatedDocuments: 'Carica documenti',
      uploadNoPermission: 'Non hai il permesso di caricare documenti.',
    },
    searchPlaceholder: 'Cerca documenti',
  },
  uploadModal: {
    header: 'Carica Documenti',
    anonymize: 'Anonimizza documenti',
    anonymizeTypesLabel: 'Tipi di entità da anonimizzare (opzionale)',
    anonymizeTypesPlaceholder: 'es. persona, luogo, altro',
    anonymizeTypesHelp:
      'Elenco separato da virgole. Lascia vuoto per anonimizzare tutte le entità.',
    tabs: {
      json: 'Documenti JSON',
      txt: 'Documenti di Testo Semplice',
    },
    jsonTab: {
      dropFiles: 'Rilascia i file qui',
      clickSelect: 'Clicca per selezionare o trascina file JSON',
      description: 'Carica documenti JSON pre-annotati',
    },
    txtTab: {
      dropFiles: 'Rilascia i file qui',
      clickSelect: 'Clicca per selezionare o trascina file TXT',
      description:
        'I file verranno automaticamente annotati prima del caricamento',
      configLabel: 'Configurazione Annotazione',
      configPlaceholder: 'Seleziona configurazione (o usa attiva)',
      configText: 'Usando configurazione: {name}',
      configActive: 'Usando configurazione attiva: {name}',
      configDefault:
        'Usando servizi predefiniti (nessuna configurazione attiva)',
    },
    selectedFiles: 'File Selezionati ({n})',
    uploading: {
      json: 'Caricamento documenti...',
      txt: 'Annotazione e caricamento documenti...',
    },
    progress: '{completed} di {total} completati ({failed} falliti)',
    complete: 'Caricamento Completato!',
    success:
      'Caricati con successo {completed} di {total} documenti ({failed} falliti)',
    errors: 'Errori:',
    buttons: {
      close: 'Chiudi',
      uploading: 'Caricamento...',
      upload: 'Carica {n} file',
    },
  },
  signIn: {
    title: 'DAVE',
    subtitle: 'Data Analysis and Visualization Environment',
    errors: {
      authFailed: 'Autenticazione fallita. Riprova.',
      accessDenied:
        'Accesso negato. Non hai il permesso di accedere a questa applicazione.',
      genericError: "Si è verificato un errore durante l'accesso. Riprova.",
    },
    button: {
      signingIn: 'Accesso in corso...',
      signIn: 'Accedi con Keycloak',
    },
    redirectMessage: "Verrai reindirizzato a Keycloak per l'autenticazione",
  },
  infer: {
    subTitle: 'Qui puoi provare la pipeline corrente.',
    computeBtn: 'Processa',
    nWords: '{n} parole',
    toolbar: {
      browseDocs: 'Esplora documenti',
      logout: 'Esci',
    },
    selectAnnotationSet: 'Set',
  },
  documents: {
    toolbar: {
      logout: 'Esci',
      searchInput: 'Cerca un documento',
    },
    modals: {
      searchInput: 'Cerca documenti...',
      noResults: 'Non sono presenti risultati per la tua ricerca',
    },
    addCard: {
      title: 'Aggiungi documento',
      subTitle: 'Carica un nuovo documento da annotare',
    },
    title: 'Documenti ({n})',
    editedAgo: 'Modificato {time} fa',
  },
  collections: {
    backToCollections: 'Torna alle collezioni',
    deleteDocument: 'Elimina documento',
    deleteDocumentTitle: 'Eliminare il documento?',
    deleteDocumentBody:
      '“{name}” verrà eliminato definitivamente. Non potrai annullare questa azione.',
    deleteDocumentError: 'Impossibile eliminare il documento.',
    title: 'Collezioni',
    addCollection: 'Aggiungi Collezione',
    searchPlaceholder: 'Cerca collezioni per nome...',
    noSearchResults: 'Nessuna collezione corrisponde alla ricerca.',
    descriptionPlaceholder: 'Nessuna descrizione',
    documentsCount: '{n} documenti',
    documentCountSingular: '{n} documento',
    loadError: 'Impossibile caricare le collezioni.',
    emptyState: 'Nessuna collezione ancora. Crea la tua prima!',
    download: 'Scarica',
    edit: 'Modifica',
    delete: 'Elimina',
    sharedWith: 'Condiviso con:',
    editModalTitle: 'Modifica Collezione',
    newModalTitle: 'Nuova Collezione',
    nameLabel: 'Nome',
    nameInputPlaceholder: 'Nome collezione',
    descriptionLabel: 'Descrizione',
    descriptionInputPlaceholder: 'Descrizione collezione...',
    shareWithLabel: 'Condividi con...',
    noUsersAvailable: 'Nessun utente disponibile.',
    createError: 'Impossibile creare la collezione.',
    updateError: 'Impossibile aggiornare la collezione.',
    deleteModalTitle: 'Elimina “{name}”',
    deleteModalWarning:
      'Attenzione! Questa azione è permanente, tutti i file e le annotazioni in questa collezione verranno rimossi. Per confermare, digita “{name}” nel campo sottostante',
    typeToConfirmPlaceholder: 'Scrivi qui...',
    deleteError: 'Impossibile eliminare la collezione.',
    confirm: 'Conferma',
    cancel: 'Annulla',
    update: 'Aggiorna',
    editCollectionConfig: 'Modifica configurazione collezione',
    typesToHide: 'Tipi da nascondere',
    selectTypes: 'Seleziona tipi',
    typesSaved: 'Tipi salvati',
    errorSavingTypes: 'Errore nel salvataggio dei tipi',
    typesOrder: 'Ordine dei filtri facet',
    typeColorsHint:
      'I colori vengono assegnati automaticamente ai nuovi tipi e restano fissi. Clicca su un campione per cambiarlo.',
    resetColor: 'Ripristina',
  },
  chat: {
    initialMessage: 'Ciao, come posso aiutarti?',
    resources: 'Risorse',
    typeQuestionPlaceholder: 'Fai una domanda o cerca nei tuoi documenti...',
    thinking: 'Sto pensando',
    thinkingEffort: 'Livello di ragionamento',
    thinkingEffortTooltip:
      'Quanto il modello ragiona prima di rispondere. Disattivato esclude il ragionamento; livelli più alti sono più lenti ma possono essere più accurati.',
    thinkingOff: 'Disattivato',
    thinkingLow: 'Basso',
    thinkingMedium: 'Medio',
    thinkingHigh: 'Alto',
    thinkingTooltip:
      'Quanto il modello ragiona prima di rispondere. Più alto è più lento ma può essere più accurato. Non usato nelle modalità agenti e ricerca approfondita.',
    mode: 'Modalità di risposta',
    modeTooltip:
      "Standard: un solo passaggio di recupero, poi la risposta. Agenti: più agenti AI riformulano la domanda, recuperano dai documenti, verificano il contesto e controllano le citazioni; più lento ma più accurato. Agente con strumenti: l'AI decide da sola cosa cercare, trovare alla lettera o leggere nei documenti, passo dopo passo, finché può rispondere; ideale con modelli grandi che supportano le chiamate a strumenti. Ricerca approfondita: divide la domanda in sotto-domande, cerca nei documenti in più passaggi e scrive un report lungo con citazioni; richiede minuti. Automatica: sceglie per ogni domanda tra una risposta rapida (una sola ricerca), Agenti e Ricerca approfondita.",
    modeStandard: 'RAG standard',
    modeAgent: 'Modalità agenti',
    modeDeep: 'Ricerca approfondita',
    modeAuto: 'Automatica',
    modeTools: 'Agente con strumenti',
    sourcesPanelTitle: 'Fonti',
    passages: 'passaggi',
    showSources: 'mostra',
    closeSources: 'Chiudi le fonti',
    noSources: 'Nessuna fonte per questa domanda.',
    emptyChatTitle: 'Fai una domanda sui documenti',
    emptyChatHint:
      "Questa chat risponde a domande sul contenuto dei documenti dell'archivio: persone, eventi, date, clausole. Non risponde a domande sull'uso di DAVE.",
    reasoning: 'Ragionamento',
    modeHelpStandard:
      'Una ricerca nei documenti, poi una risposta. La più veloce.',
    modeHelpAuto:
      'Sceglie per ogni domanda: una ricerca rapida per i fatti semplici, gli agenti per le domande più difficili, la ricerca approfondita per le richieste esplicite di report.',
    modeHelpAgent:
      'Più passaggi AI riformulano la domanda, cercano nei documenti, verificano che il contesto basti e controllano le citazioni. Più lenta, più accurata.',
    modeHelpTools:
      "L'AI decide da sola cosa cercare, trovare alla lettera o leggere nei documenti, passo dopo passo, finché può rispondere. Ideale con modelli grandi.",
    modeHelpDeep:
      'Divide la domanda in sotto-domande, cerca in più passaggi e scrive un report lungo con citazioni. Richiede minuti.',
    reasoningHelp:
      'Quanto ragiona il modello prima di rispondere. Più alto è più lento ma può essere più accurato.',
    reasoningHelpAgent:
      'Non usato in questa modalità: ogni passaggio degli agenti usa il suo.',
    limitToDocument: 'Solo questo documento',
    limitToSearch: 'Solo i documenti mostrati',
    limitHelpOff: 'Disattivato: la risposta può usare tutta la collezione.',
    limitHelpOnDocument:
      'Attivo: la risposta usa solo il documento aperto in questa pagina.',
    limitHelpOnSearch:
      'Attivo: la risposta usa solo i documenti dei risultati di ricerca e dei filtri correnti.',
    send: 'Invia',
    resetChat: 'Resetta chat',
    predefinedQuestions: 'Domande predefinite',
    selectQuestion: 'Seleziona una domanda',
    selectPredefinedQuestionTooltip:
      "Seleziona una domanda predefinita per riempire l'input della chat",
    temperature: 'Temperatura',
    temperatureTooltip:
      "Valori più alti (più vicini a 1) risulteranno in output più diversi, mentre valori più bassi (più vicini a 0) rendono l'output del modello più deterministico.",
    maxNewTokens: 'Massimi nuovi token',
    maxNewTokensTooltip:
      'Questo determina la lunghezza massima del testo generato. Il modello smetterà di generare ulteriori token dopo questo limite.',
    topP: 'Top p',
    topPTooltip:
      "Conosciuto anche come campionamento del nucleo. È un'alternativa alla temperatura e controlla la casualità in modo leggermente diverso. Il modello campionerà dal più piccolo insieme possibile di token la cui probabilità cumulativa supera il valore top_p.",
    topK: 'Top k',
    topKTooltip:
      'Imposta il valore top_k da utilizzare per il campionamento. Limita il numero di token che il modello può scegliere. Un valore più alto farà sì che il modello consideri più token, mentre un valore più basso farà sì che ne consideri di meno.',
    frequencyPenalty: 'Penalità frequenza',
    frequencyPenaltyTooltip:
      'Può essere utilizzato per penalizzare token più frequenti, cambiando quanto il modello usa frasi o risposte comuni. Valori positivi faranno sì che il modello eviti token frequenti, mentre valori negativi lo faranno preferire token frequenti.',
    retrievalMethod: 'Metodo di recupero',
    hybridRetrieval: 'Recupero ibrido',
    hybridRetrievalNoNer: 'Recupero ibrido senza NER',
    dense: 'Denso',
    fullText: 'Testo completo',
    none: 'Nessuno',
    forceRag: 'Forza RAG',
    forceRagTooltip:
      "Forza l'uso di RAG anche se il recupero regolare sarebbe sufficiente.",
    useMultiAgentSystem: 'Usa sistema multi-agente',
    useMultiAgentTooltip:
      'Abilita il Sistema Multi-Agente per risposte migliorate utilizzando più agenti AI che riformulano la domanda, recuperano dai documenti, verificano il contesto e controllano le citazioni',
    systemPrompt: 'Prompt di sistema',
    systemPromptTooltip:
      'Qui puoi aggiungere il tuo prompt di sistema che determina il comportamento del modello AI.',
    useCurrentDocumentContext: 'Usa il contesto del documento corrente',
    useCurrentSearchResultsContext:
      'Usa il contesto dei risultati di ricerca correnti',
    dave: 'Dave',
    you: 'Tu',
    contextSources: 'Fonti di contesto:',
    relevantPassages: 'Passaggi rilevanti:',
    fullDocument: 'Documento completo',
    hidePassages: 'Nascondi passaggi',
    fullDocumentSections: 'Documento completo · {n} sezioni',
    fullDocumentNote:
      'Il documento è stato letto per intero; queste sono le sezioni da cui è stata scritta la risposta.',
    searchingDocuments: 'Ricerca di documenti rilevanti...',
    generating: 'Generazione...',
    thankYouRating: 'Grazie per la tua valutazione',
    rateConversation: 'Valuta la conversazione!',
    conversationRatedSuccessfully: 'Conversazione valutata con successo',
    errorRatingConversation: 'Errore nella valutazione della conversazione',
    errorGeneratingResponse:
      'Spiacente, si è verificato un errore nella generazione della risposta.',
    document: 'Documento',
    showPrompt: 'Mostra Prompt Completo',
    hidePrompt: 'Nascondi Prompt Completo',
    notAllowed: 'Chat non disponibile',
    notAllowedDescription:
      'Non hai il permesso di utilizzare la funzionalità di chat.',
    devModeNotAllowed: 'Modalità sviluppatore non disponibile',
    devModeNotAllowedDescription:
      'Non hai il permesso di utilizzare la modalità sviluppatore.',
  },
  search: {
    facets: {
      deAnonymize: 'Mostra nomi reali',
      anonymize: 'Nascondi nomi reali',
      deAnonymizeTooltip: 'Mostra nomi reali (de-anonimizza)',
      anonymizeTooltip: 'Nascondi nomi reali (mostra anonimizzati)',
    },
    documents: 'Documenti',
    results: 'risultati',
    for: 'per',
    resultsFor: '{count} risultati per “{query}”',
    loadMore: 'Carica di più',
    loadLess: 'Carica di meno',
    filter: 'Filtro',
    findFilter: 'Trova filtro',
    noMatchingFilters: 'Nessun filtro corrispondente',
    clearAllFilters: 'Cancella tutti i filtri',
    searchFilter: 'Cerca un filtro',
    removeAll: 'Rimuovi tutto',
    collapseAll: 'Comprimi tutto',
    byFacet: 'Per {facet}',
    filtersTitle: 'Filtri',
    searchDocuments: 'Cerca nei documenti',
    addDocuments: 'Aggiungi documenti',
    noDocuments: 'Nessun documento trovato.',
    findFacet: 'Trova {facet}',
    showLess: 'Mostra meno',
    showMore: 'Mostra di più',
    searchHelpButtonLabel: 'Come cercare',
    searchHelpTitle: 'Come cercare',
    searchHelpIntro:
      'Per impostazione predefinita, tutti i termini di ricerca devono comparire nel documento (AND), in qualsiasi ordine.',
    searchHelpExactMatchTitle: 'Corrispondenza esatta',
    searchHelpExactMatchBody:
      'Metti una parola o una frase tra virgolette. Ad esempio, “accordo transattivo”.',
    searchHelpExcludeTitle: 'Escludi parole',
    searchHelpExcludeBody:
      'Metti - davanti a una parola da escludere. Ad esempio, avvocato -convenuto.',
    searchHelpCombinedTitle: 'Ricerca combinata',
    searchHelpCombinedBody:
      'Usa OR o | per cercare uno dei due termini. Ad esempio, avvocato OR convenuto.',
    searchHelpTypoTitle: 'Errori di ortografia',
    searchHelpTypoBody:
      'Aggiungi ~1 dopo una parola per includere anche grafie simili. Ad esempio, convenutu~1 trova anche convenuto.',
    searchHelpPartialTitle: 'Parole parziali',
    searchHelpPartialBody:
      'Usa * per trovare tutte le desinenze. Ad esempio, contratt* trova contratto, contratti e contrattuale. Usa ? per una singola lettera mancante. Ad esempio, avvocat? trova avvocato e avvocati.',
    searchHelpClose: 'Chiudi',
    sidePanel: {
      ribbonLabel: 'Pannelli dei documenti',
      chat: 'Chat con i documenti',
      filters: 'Filtri',
      entities: 'Browser entità',
      resizeHandle: 'Ridimensiona il pannello laterale',
    },
  },
  document: {
    typeFilterAll: 'Tutti',
    documentNotFound: 'Documento non trovato',
    notAuthorized: 'Non autorizzato',
    noLinks: 'Non ci sono collegamenti.',
    annotationLinkTooltip: {
      noLink: 'Nessun link disponibile',
    },
    clustersUpdated: 'Cluster aggiornati',
    selectionOverlaps: "La selezione si sovrappone a un'annotazione esistente.",
    swapClusters: 'Scambia i cluster',
    candidateAdded: 'Candidato aggiunto',
    resourceLinkPlaceholder: 'Link alla risorsa...',
    typePlaceholder: 'Tipo',
    deleteAnnotationSetConfirm:
      'Stai per eliminare un insieme di annotazioni e tutte le sue annotazioni. Sei sicuro?',
    toolbar: {
      logout: 'Esci',
      backToDocuments: 'Torna ai documenti',
      save: 'Salva',
      saving: 'Salvataggio...',
      saved: 'Salvato',
      retry: 'Riprova',
      saveError: 'Errore',
      lastSaved: 'Ultimo salvataggio:',
      justNow: 'adesso',
      minuteAgo: 'minuto fa',
      minutesAgo: 'minuti fa',
      hourAgo: 'ora fa',
      hoursAgo: 'ore fa',
      dayAgo: 'giorno fa',
      daysAgo: 'giorni fa',
      lastSavedAt: 'Ultimo salvataggio alle',
      savingTooltip: 'Salvataggio in corso...',
      savedTooltip: 'Tutte le modifiche salvate',
      errorTooltip: 'Errore durante il salvataggio. Clicca per riprovare.',
      unsavedChanges: 'modifiche non salvate',
      leaveTitle: '“{name}” è stato modificato',
      leaveMessage: 'Vuoi salvare le modifiche prima di uscire?',
      leaveYes: 'Sì',
      leaveNo: 'No',
      leaveCancel: 'Annulla',
      leaveSaveFailed:
        'Salvataggio non riuscito. Riprova, oppure esci senza salvare.',
      label: 'Barra degli strumenti del documento',
      highlight: 'Evidenzia annotazione',
      erase: 'Cancella annotazione',
      filter: 'Filtra annotazioni',
      type: 'Tipo',
      typeFilter: {
        searchPlaceholder: 'Cerca un tipo',
        removeAll: 'Rimuovi tutti',
        reset: 'Ripristina',
        noResults: 'Nessun tipo corrispondente',
        newTypePlaceholder: 'Nuovo tipo...',
        newTypeConfirm: 'Crea tipo',
      },
    },
    annotationTypeMenu: {
      title: 'Aggiungi annotazione',
      addType: 'Aggiungi tipo',
    },
    subToolbar: {
      anonimize: 'Anonimizza i nomi di persona',
      deAnonimize: 'De-anonimizza documento',
      annotationSet: {
        label: 'Set',
        new: 'Nuovo set di annotazioni',
      },
      types: {
        label: 'Tipi',
      },
    },
    leftSidebar: {
      actionsTooltips: {
        clusters: 'Entità',
        annotationDetails: 'Dettagli annotazione',
        settings: 'Impostazioni annotazioni',
      },
      clustersContent: {
        alphabeticalOrder: 'Alfabetico',
        mentionOrder: 'Numero di menzioni',
        title: 'Entità',
        description: 'Visualizza i cluster delle entità con le loro menzioni',
        mentions: '{n} menzioni',
        edit: 'Modifica',
        searchPlaceholder: "Cerca un'entità",
        collapseAll: 'Comprimi tutto',
        orderBy: 'Ordina per:',
        moveMentions: 'Sposta menzioni',
        noResults: 'Nessuna entità corrispondente',
        backToEntities: 'Torna alle entità',
        helpButtonLabel: 'Informazioni sulle entità',
        helpTitle: 'Informazioni sulle entità',
        helpIntro:
          'Un’entità è un singolo “concetto” di cui parla il documento (una persona, un’organizzazione, un luogo, una legge, ecc.).',
        helpMentionsGrouped:
          'Tutte le menzioni che si riferiscono allo stesso “concetto” sono raggruppate in un’unica entità.',
        helpBuiltFromAnnotations:
          'Le entità sono create a partire dalle annotazioni del documento, quindi riflettono il testo annotato.',
        helpGroupedByType: 'Le entità sono raggruppate per tipo.',
        helpAnnotating:
          'Quando annoti una porzione di testo nel documento, stai creando una menzione. Questa viene aggiunta a un’entità esistente con lo stesso testo e tipo, oppure viene creata una nuova entità con quella sola menzione. Per raggruppare più menzioni nella stessa entità, puoi usare il pulsante “Sposta menzioni”.',
        helpExamplesTitle: 'Esempi',
        helpExampleSameEntity:
          'Il documento contiene già un’entità {personPill} chiamata “Smith”. Annotando un altro “Smith” come {personPill}, la nuova menzione viene aggiunta all’entità esistente.',
        helpExampleNewType:
          'Annotare “Smith” come {orgPill} crea una nuova entità {orgPill} chiamata “Smith”, perché il tipo è diverso.',
        helpExampleNewEntity:
          'Annotare “John Smith” come {personPill} crea una nuova entità {personPill} chiamata “John Smith”, perché il testo è diverso.',
        helpExampleJoin:
          'Se “Smith” e “John Smith” si riferiscono alla stessa cosa, usa “Sposta menzioni” per spostare le loro menzioni in un’unica entità.',
      },
      annotationDetailsContent: {
        title: 'Dettagli annotazione',
        description:
          "Clicca su un'annotazione nel documento per vederne i dettagli",
        empty: 'Clicca su una menzione per iniziare',
        context: 'Contesto',
        type: 'Tipo',
        link: 'Link',
        otherCandidates: 'Altri candidati',
        editLinks: 'Modifica link',
        searchType: 'Cerca un tipo',
        noTypes: 'Nessun tipo trovato',
        noPrimaryLink:
          'Questa annotazione non ha ancora un link corrispondente. Puoi aggiungerne uno o scegliere un candidato.',
        noCandidates: 'Questa annotazione non ha link candidati.',
      },
      settingsContent: {
        title: 'Impostazioni annotazioni',
        description:
          'Rimuovi i tipi di entità in questo documento. Aggiungi nuovi tipi.',
        addType: 'Aggiungi nuovo tipo',
        deleteType: 'Rimuovi tipo',
        empty: 'Nessun tipo di entità.',
      },
    },
    modals: {
      addType: {
        title: 'Aggiungi tipo entità',
        description:
          'Crea un nuovo tipo con cui annotare entità in questo documento.',
        typeNameInput: 'Nome del nuovo tipo*:',
        typeNamePlaceholder: 'Nome...',
        subClassOf: 'Sottotipo di (opzionale):',
        subtypePlaceholder: 'Seleziona tipo',
        alreadyExists: 'Esiste già un tipo con questo nome.',
        colorInput: 'Colore',
        btnConfirm: 'Conferma',
        btnCancel: 'Annulla',
      },
      deleteType: {
        title: 'Elimina “{name}”',
        description:
          'Eliminando “{name}” da questo documento, eliminerai anche tutte le annotazioni con questo tipo di entità da “{document}” e tutti i sottotipi e le rispettive annotazioni. Confermi?',
        btnConfirm: 'Conferma',
        btnCancel: 'Annulla',
      },
      addAnnotationSet: {
        title: 'Crea un nuovo set di annotazioni',
        description:
          'Crea un nuovo set di annotazioni. Seleziona un preset vuoto, oppure parti da un set esistente',
        nameInput: 'Nome set di annotazione',
        presetInput: 'Preset',
      },
      editAnnotation: {
        title: 'Modifica link',
        description:
          'Seleziona il link che vuoi impostare come primario. È quello che apparirà nel documento.',
        primaryLink: 'Link primario',
        otherCandidates: 'Altri candidati',
        addLink: 'Aggiungi link',
        context: 'Contesto',
        type: 'Tipo',
        typeDescription:
          "Modifica il tipo dell'entità selezionando tra quelli disponibili.",
        links: 'Link',
        linksDescription:
          'Modifica i link selezionando il vero candidato fra le entità disponibili',
        searchLink: 'Cerca link...',
        addCandidate: {
          btn: 'Aggiungi candidato',
          title: 'Nuovo link',
          description:
            'Aggiungi un nuovo candidato inserendo direttamente il link della risorsa, oppure compilando il form.',
          add: 'Aggiungi',
          candidateTitle: 'Nome',
          candidateTitlePlaceholder: 'Scrivi qui...',
          candidateDescription: 'Descrizione candidato',
          resourceLink: 'Link alla risorsa',
          resourceLinkPlaceholder: 'Incolla qui il link',
          setAsPrimary: 'Imposta come link primario',
        },
        btnConfirm: 'Conferma',
        btnCancel: 'Annulla',
      },
    },
    editClusters: 'Modifica cluster',
    modifyClusters: 'Modifica cluster',
    sourceCluster: 'Cluster sorgente',
    selectCluster: 'Seleziona un cluster',
    destinationCluster: 'Cluster destinazione',
    selectAll: 'Seleziona tutto',
    save: 'Salva',
    cancel: 'Annulla',
    create: 'Crea',
    emptyPreset: 'Vuoto (senza annotazioni preesistenti)',
    linksInfo: 'Informazioni Links',
    otherCandidates: 'Altri candidati',
    newEntityMessage:
      "L'annotazione è stata riconosciuta come una nuova entità non presente nella base di conoscenza.",
    tag: 'Tag',
    search: 'Cerca',
    noUpdatePermission: 'Non hai il permesso di modificare questo documento.',
  },

  settings: {
    title: 'Impostazioni',
    subtitle: 'Configura la tua esperienza DAVE e gestisci le integrazioni',
    language: {
      label: 'Lingua',
      description: "Scegli la lingua per l'interfaccia",
      selectPlaceholder: 'Seleziona lingua',
      english: 'Inglese',
      italian: 'Italiano',
    },
    llmConfig: {
      title: 'Configurazione LLM',
      description:
        'Configura endpoint API LLM personalizzati, chiavi API e preferenze del modello. Usa la tua API compatibile con OpenAI o mantieni la configurazione predefinita.',
    },
    generalSettings: {
      title: 'Impostazioni Generali',
      description:
        "Presto disponibile: Configura le preferenze generali dell'applicazione e le opzioni di visualizzazione.",
    },
    adminPanel: {
      title: 'Pannello Admin',
      description:
        'Gestisci i permessi dei ruoli di sistema e la configurazione avanzata.',
    },
    annotationConfig: {
      title: 'Configurazione annotazione',
      header: 'Configurazione Annotazione',
      buttons: {
        new: 'Nuovo',
        update: 'Salva configurazione corrente',
        saveAs: 'Salva come...',
      },
      configSelector: {
        label: 'Seleziona Configurazione:',
        placeholder: 'Seleziona una configurazione',
        activeSuffix: ' (Attiva)',
        setActive: 'Imposta come Attiva',
        delete: 'Elimina',
        activeNote:
          "✓ Questa configurazione è attiva e verrà utilizzata per l'annotazione",
      },
      description:
        'Configura servizi persistiti e scegli quale implementazione la pipeline di annotazione dovrebbe utilizzare per ogni slot.',
      addService: {
        title: 'Aggiungi nuovo servizio',
        nameLabel: 'Nome',
        namePlaceholder: 'es. NER-service-1',
        uriLabel: 'URI',
        uriPlaceholder: 'http://localhost:8001/ner',
        typeLabel: 'Tipo',
        createButton: 'Crea servizio',
        creating: 'Creazione...',
        note: 'I servizi sono persistiti nel microservizio documenti. Devi essere autenticato.',
      },
      availableServices: {
        title: 'Servizi disponibili',
        loading: 'Caricamento servizi…',
        count: '{n} servizio(i)',
        edit: 'Modifica',
        delete: 'Elimina',
      },
      pipeline: {
        title: 'Selezione slot pipeline',
        description:
          "Scegli un'implementazione per ogni slot della pipeline. Le selezioni sono memorizzate localmente.",
        slotLabel: '{slot}',
        selectImpl: "Seleziona un'implementazione di servizio",
        clear: 'Cancella',
        chooseService: 'Scegli servizio (solo servizi di tipo: {slot})',
        notSelected: '-- non selezionato --',
        noServices: '-- nessun servizio per questo slot --',
        previewLabel: 'Anteprima servizio selezionato',
        noService: 'Nessun servizio selezionato',
        quickAdd: 'Aggiunta rapida e selezione',
        prefillButton: 'Precompila',
        prefillModalTitle:
          'Creare un nuovo servizio e selezionarlo per lo slot {slot}?',
        prefillModalContent: 'Clicca OK per continuare e compilare i dettagli.',
        createSelectButton: 'Crea e seleziona',
        createSelectModalTitle: 'Crea e seleziona servizio',
        namePlaceholder: 'Nome servizio (es. my-ner)',
        uriPlaceholder: 'URI servizio (es. http://localhost:8001/ner)',
        validationWarning: 'Nome e URI richiesti',
        successMessage: 'Servizio creato e selezionato',
      },
      preview: {
        title: 'Configurazione selezionata persistita (anteprima)',
      },
      saveModal: {
        updateTitle: 'Aggiorna Configurazione',
        saveTitle: 'Salva Nuova Configurazione',
        nameLabel: 'Nome Configurazione:',
        namePlaceholder: 'Inserisci nome configurazione',
        updateNote: 'Questo aggiornerà la configurazione esistente "{name}".',
        setActiveLabel: 'Imposta come configurazione attiva',
        createNoteActive:
          "Verrà creata una nuova configurazione. Verrà impostata come attiva e utilizzata per l'annotazione.",
        createNoteInactive: 'Puoi attivarla più tardi dal menu a tendina.',
      },
      messages: {
        signInRequired: 'Devi essere autenticato.',
        nameRequired: 'Il nome della configurazione è richiesto.',
        serviceCreated: 'Servizio creato',
        serviceDeleted: 'Servizio eliminato',
        serviceUpdated: 'Servizio aggiornato',
        configUpdated: 'Configurazione aggiornata',
        configSaved: 'Configurazione salvata e attivata',
        configCreated: 'Configurazione creata',
        configActivated: 'Configurazione attivata',
        configDeleted: 'Configurazione eliminata',
        configLoaded: 'Configurazione caricata: {name}',
        newConfigStarted: 'Avviata nuova configurazione',
        createFailed: 'Impossibile creare servizio: {error}',
        deleteFailed: 'Impossibile eliminare servizio: {error}',
        updateFailed: 'Impossibile aggiornare servizio: {error}',
        saveFailed: 'Impossibile salvare configurazione: {error}',
        activateFailed: 'Impossibile attivare configurazione: {error}',
        loadFailed: 'Impossibile caricare configurazione: {error}',
      },
    },
  },
  settingsLLM: {
    breadcrumb: 'Impostazioni',
    title: 'Configurazione LLM',
    subtitle:
      'Configura impostazioni API LLM personalizzate. Quando abilitata, DAVE utilizzerà la tua configurazione personalizzata invece delle impostazioni predefinite. Tutti i dati sensibili sono crittografati prima di essere memorizzati nel tuo browser.',
    infoBox: {
      title: 'Crittografia e Sicurezza:',
      content:
        'La tua chiave API e altre impostazioni sono crittografate utilizzando la crittografia AES-GCM prima di essere memorizzate nella memoria locale del tuo browser. La crittografia utilizza una chiave specifica del dispositivo, il che significa che le tue impostazioni sono legate a questo browser e dispositivo.',
    },
    switch: {
      label: 'Usa Impostazioni LLM Personalizzate',
      help: 'Abilita questo per utilizzare la tua configurazione API personalizzata. Quando disabilitato, il sistema utilizzerà le impostazioni di ambiente predefinite.',
    },
    alertBox: {
      title: 'Importante:',
      content:
        'Assicurati che il tuo endpoint API sia compatibile con OpenAI (supporta lo stesso formato API). Questo funziona con OpenAI, Azure OpenAI, modelli locali tramite text-generation-webui, LM Studio, Ollama con endpoint compatibili con OpenAI e servizi simili.',
    },
    form: {
      baseURL: {
        label: 'URL Base API',
        placeholder: 'https://api.openai.com/v1',
        help: "L'URL base per il tuo endpoint API LLM. Esempi:\n• OpenAI: https://api.openai.com/v1\n• Server locale: http://localhost:8000/v1\n• Azure OpenAI: https://your-resource.openai.azure.com/openai/deployments/your-deployment",
      },
      apiKey: {
        label: 'Chiave API',
        placeholder: 'sk-...',
        help: "La tua chiave API per l'autenticazione. Verrà crittografata prima dell'archiviazione. Per modelli locali che non richiedono autenticazione, puoi utilizzare qualsiasi valore placeholder.",
      },
      model: {
        label: 'Nome Modello',
        placeholder: 'gpt-4, phi4-mini, llama-3.1, ecc.',
        help: "L'identificatore del modello da utilizzare. Dipende dal tuo fornitore API:\n• OpenAI: gpt-4, gpt-3.5-turbo\n• Modelli locali: phi4-mini, llama-3.1-8b, ecc.\nControlla la documentazione del tuo fornitore API per i modelli disponibili.",
      },
      enableMessageHistory: {
        label: 'Abilita Cronologia Messaggi',
        help: "Quando abilitato, l'intera cronologia della conversazione verrà inviata al LLM, permettendogli di fare riferimento ai messaggi precedenti. Quando disabilitato, solo il messaggio corrente e il prompt di sistema vengono inviati, riducendo l'uso dei token ma perdendo il contesto della conversazione.",
      },
    },
    generationDefaults: {
      title: 'Impostazioni Predefinite di Generazione',
      description:
        'Imposta i valori predefiniti per i parametri di generazione del testo. Questi verranno utilizzati come valori iniziali quando si avvia una nuova chat.',
      systemPrompt: 'Prompt di Sistema Predefinito',
      systemPromptHelp:
        'Il prompt di sistema inviato al LLM. Usa {{CONTEXT}} e {{QUESTION}} come segnaposto in modalità sviluppatore. Lascia vuoto per usare quello predefinito.',
      temperature: 'Temperatura',
      temperatureHelp:
        "Controlla la casualità. Valori più bassi rendono l'output più focalizzato e deterministico (0.0-2.0). Predefinito: 0.7",
      maxTokens: 'Token Massimi',
      maxTokensHelp:
        'Lunghezza massima del testo generato (100-131072). Predefinito: 8192',
      topP: 'Top P',
      topPHelp:
        'Soglia di campionamento del nucleo (0.0-1.0). Predefinito: 0.65',
      topK: 'Top K',
      topKHelp:
        'Limita la selezione dei token alle prime K scelte (1-100). Predefinito: 40',
      frequencyPenalty: 'Penalità di Frequenza',
      frequencyPenaltyHelp:
        'Penalizza la ripetizione dei token (1.0-2.0). Valori più alti riducono la ripetizione. Predefinito: 1.15',
      thinkingEffort: 'Livello di ragionamento',
      thinkingEffortHelp:
        'Quanto il modello ragiona prima di rispondere. Off disattiva il ragionamento. Predefinito: Medio',
      resetToDefaults: 'Ripristina Predefiniti',
    },
    test: {
      button: '🔌 Test Connessione',
      testing: 'Test Connessione...',
      success: 'Successo',
      failed: 'Fallito',
      response: 'Risposta:',
    },
    buttons: {
      save: 'Salva Impostazioni',
      saving: 'Salvataggio...',
      clear: 'Cancella Impostazioni',
      success: '✓ Impostazioni salvate con successo!',
    },
    proTip: {
      title: 'Suggerimento Pro:',
      content:
        'Usa il pulsante "Test Connessione" sopra per verificare la tua configurazione prima di salvare. Questo invia un semplice messaggio di test per assicurarsi che il tuo URL API, chiave e modello funzionino correttamente. Puoi sempre cancellare le impostazioni per tornare ai valori predefiniti se necessario.',
    },
    messages: {
      enableCustom: 'Abilita prima le impostazioni personalizzate.',
      fillRequired: "Compila almeno l'URL Base API e il Nome Modello.",
      confirmClear:
        'Sei sicuro di voler cancellare tutte le impostazioni LLM personalizzate? Questo ripristinerà la configurazione predefinita.',
      saveFailed: 'Impossibile salvare le impostazioni. Riprova.',
      clearFailed: 'Impossibile cancellare le impostazioni. Riprova.',
      testFailed: 'Test fallito: {error}',
    },
  },
  common: {
    loading: 'Caricamento...',
    showNames: 'Mostra Nomi',
    hideNames: 'Nascondi Nomi',
    toolbar: {
      back: 'Indietro',
      browseDocs: 'Sfoglia Documenti',
      logout: 'Esci',
      login: 'Accedi',
      browseEntities: 'Entità',
      manageTaxonomy: 'Gestisci Tassonomia',
      annotationConfig: 'Config. Annotazione',
      settings: 'Impostazioni',
    },
  },
  admin: {
    title: 'Pannello Admin',
    subtitle: 'Gestisci la configurazione di sistema',
    notAuthorized: 'Accesso negato',
    notAuthorizedDescription:
      'Devi avere il ruolo admin per accedere a questa pagina.',
    nav: {
      permissions: 'Permessi',
      users: 'Utenti',
    },
    permissions: {
      title: 'Permessi',
      description:
        'Configura quali ruoli possono eseguire ogni azione nel sistema.',
      actionLabel: 'Azione',
      save: 'Salva modifiche',
      saving: 'Salvataggio…',
      saved: 'Salvato!',
      saveError: 'Impossibile salvare i permessi. Riprova.',
      sections: {
        collections: 'Collezioni',
        document: 'Documento',
        chat: 'Chat',
        settings: 'Impostazioni',
      },
      actions: {
        create: 'Crea',
        update: 'Modifica',
        delete: 'Elimina',
        view: 'Visualizza',
        deAnonimize: 'De-anonimizza',
        canUse: 'Può usare',
        canDevMode: 'Modalità sviluppatore',
        llm: 'Impostazioni LLM',
        pipeline: 'Pipeline',
      },
      roles: {
        admin: 'Admin',
        editor: 'Editor',
        viewer: 'Viewer',
      },
    },
    users: {
      title: 'Gestione Utenti',
      subtitle: 'Crea e gestisci gli account utente e i loro ruoli.',
      notEnabled:
        "La gestione utenti non è disponibile quando l'autenticazione è disabilitata.",
      addUser: 'Aggiungi Utente',
      editUser: 'Modifica Utente',
      createSuccess: 'Utente creato con successo.',
      updateSuccess: 'Utente aggiornato con successo.',
      deleteSuccess: 'Utente eliminato con successo.',
      errorCreate: "Impossibile creare l'utente. Riprova.",
      errorUpdate: "Impossibile aggiornare l'utente. Riprova.",
      errorDelete: "Impossibile eliminare l'utente. Riprova.",
      errorLoad: 'Impossibile caricare gli utenti.',
      confirmPassword: 'Conferma',
      deleteUser: 'Elimina',
      deleteConfirmTitle: 'Elimina utente',
      deleteConfirmDescription:
        'Sei sicuro di voler eliminare questo utente? Questa azione non può essere annullata.',
      deleteConfirmOk: 'Elimina',
      deleteConfirmCancel: 'Annulla',
      table: {
        email: 'Email',
        name: 'Nome',
        roles: 'Ruoli',
        actions: 'Azioni',
        noRoles: 'Nessun ruolo',
      },
      form: {
        email: 'Email',
        firstName: 'Nome',
        lastName: 'Cognome',
        password: 'Password',
        passwordOptional:
          'Password (lascia vuoto per mantenere quella attuale)',
        role: 'Ruolo',
        noRole: 'Nessun ruolo',
      },
    },
  },
  clusters: {
    documents: 'Documenti',
    types: 'Tipi',
    entities: 'Entità',
    mentions: 'Menzioni',
    collectionEmpty: 'La collezione è vuota',
    noEntitiesFound: 'Il documento non ha entità',
    selectDocument: 'Seleziona un documento',
    selectType: 'Seleziona un tipo di entità',
    selectEntity: "Seleziona un'entità",
    mergeButtonLabel: 'Unisci',
    modes: {
      byDocument: 'Documenti',
      wholeCollection: 'Collezione',
    },
    merge: {
      title: 'Unisci Entità',
      description: 'Scegli due entità: la seconda verrà unita alla prima.',
      document: 'Documento',
      manualMergeTitle: 'Unione Manuale',
      keepCluster: 'Mantieni',
      mergeAwayCluster: 'Unisci',
      suggestionsTitle: 'Suggerimenti',
      suggestionsSubtitle:
        'Possibili duplicati nel documento selezionato, in base alla somiglianza dei nomi.',
      entitySelectionPlaceholder: "Scegli un'entità",
      noEntityFound: 'Nessuna entità trovata.',
      documentSelectionPlaceholder: 'Scegli un documento',
      noDocumentFound: 'Nessun documento trovato.',
      confirmMerge: 'Unisci',
      suggestions: {
        entity: 'Entità',
        type: 'Tipo',
        mentions: 'Menzioni',
        loadMore: 'Mostra di più',
        foundSuggestions: 'Trovato {total} suggerimenti.',
        noSuggestionsFound: 'Non sono stati trovati suggerimenti.',
        errorMessage: 'Impossibile calcolare suggerimenti.',
        retryButton: 'Riprova.',
      },
      modal: {
        title: 'Conferma Unione',
        message:
          'Confermi di voler unire le due entità seguenti? Questa azione è <strong>definitiva</strong>. Tutte le menzioni di {source} verranno trasferite a {destination}.',
        cancel: 'Annulla',
        confirm: 'Unisci',
        merging: 'Unendo...',
      },
      toast: {
        successTitle: 'Unione completata con successo!',
        successMessage:
          '<em>{source}</em> è stato unito correttamente a <em>{destination}</em>',
        failTitle: 'Si è verificato un errore',
        failMessage: "Impossibile completare l'unione.",
        failMessageWithClusters:
          'Impossibile unire <em>{source}</em> a <em>{destination}</em>',
      },
    },
  },
};

export default t;
