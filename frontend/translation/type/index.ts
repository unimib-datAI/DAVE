export type Translation = {
  home: {
    title: string;
    subtitle: {
      document: string;
      annotation: string;
      validation: string;
      exploration: string;
    };
    buttons: {
      seeAllDocuments: string;
      uploadAnnotatedDocuments: string;
      uploadNoPermission: string;
    };
    searchPlaceholder: string;
  };
  uploadModal: {
    header: string;
    anonymize: string;
    anonymizeTypesLabel: string;
    anonymizeTypesPlaceholder: string;
    anonymizeTypesHelp: string;
    tabs: {
      json: string;
      txt: string;
    };
    jsonTab: {
      dropFiles: string;
      clickSelect: string;
      description: string;
    };
    txtTab: {
      dropFiles: string;
      clickSelect: string;
      description: string;
      configLabel: string;
      configPlaceholder: string;
      configText: string;
      configActive: string;
      configDefault: string;
    };
    selectedFiles: string;
    uploading: {
      json: string;
      txt: string;
    };
    progress: string;
    complete: string;
    success: string;
    errors: string;
    buttons: {
      close: string;
      uploading: string;
      upload: string;
    };
  };

  signIn: {
    title: string;
    subtitle: string;
    errors: {
      authFailed: string;
      accessDenied: string;
      genericError: string;
    };
    button: {
      signingIn: string;
      signIn: string;
    };
    redirectMessage: string;
  };
  infer: {
    subTitle: string;
    computeBtn: string;
    nWords: string;
    toolbar: {
      browseDocs: string;
      logout: string;
    };
    selectAnnotationSet: 'Set';
  };
  documents: {
    toolbar: {
      logout: string;
      searchInput: string;
    };
    modals: {
      searchInput: string;
      noResults: string;
    };
    addCard: {
      title: string;
      subTitle: string;
    };
    title: string;
    editedAgo: string;
  };
  collections: {
    backToCollections: string;
    deleteDocument: string;
    deleteDocumentTitle: string;
    deleteDocumentBody: string;
    deleteDocumentError: string;
    title: string;
    addCollection: string;
    searchPlaceholder: string;
    noSearchResults: string;
    descriptionPlaceholder: string;
    documentsCount: string;
    documentCountSingular: string;
    loadError: string;
    emptyState: string;
    download: string;
    edit: string;
    delete: string;
    sharedWith: string;
    editModalTitle: string;
    newModalTitle: string;
    nameLabel: string;
    nameInputPlaceholder: string;
    descriptionLabel: string;
    descriptionInputPlaceholder: string;
    shareWithLabel: string;
    noUsersAvailable: string;
    createError: string;
    updateError: string;
    deleteModalTitle: string;
    deleteModalWarning: string;
    typeToConfirmPlaceholder: string;
    deleteError: string;
    confirm: string;
    cancel: string;
    update: string;
    editCollectionConfig: string;
    typesToHide: string;
    selectTypes: string;
    typesSaved: string;
    errorSavingTypes: string;
    typesOrder: string;
    typeColorsHint: string;
    resetColor: string;
  };
  chat: {
    initialMessage: string;
    resources: string;
    typeQuestionPlaceholder: string;
    thinking: string;
    thinkingEffort: string;
    thinkingEffortTooltip: string;
    thinkingOff: string;
    thinkingLow: string;
    thinkingMedium: string;
    thinkingHigh: string;
    thinkingTooltip: string;
    mode: string;
    modeTooltip: string;
    modeStandard: string;
    modeAgent: string;
    modeDeep: string;
    modeAuto: string;
    modeTools: string;
    sourcesPanelTitle: string;
    passages: string;
    showSources: string;
    closeSources: string;
    noSources: string;
    emptyChatTitle: string;
    emptyChatHint: string;
    reasoning: string;
    modeHelpStandard: string;
    modeHelpAuto: string;
    modeHelpAgent: string;
    modeHelpTools: string;
    modeHelpDeep: string;
    reasoningHelp: string;
    reasoningHelpAgent: string;
    limitToDocument: string;
    limitToSearch: string;
    limitHelpOff: string;
    limitHelpOnDocument: string;
    limitHelpOnSearch: string;
    send: string;
    resetChat: string;
    predefinedQuestions: string;
    selectQuestion: string;
    selectPredefinedQuestionTooltip: string;
    temperature: string;
    temperatureTooltip: string;
    maxNewTokens: string;
    maxNewTokensTooltip: string;
    topP: string;
    topPTooltip: string;
    topK: string;
    topKTooltip: string;
    frequencyPenalty: string;
    frequencyPenaltyTooltip: string;
    retrievalMethod: string;
    hybridRetrieval: string;
    hybridRetrievalNoNer: string;
    dense: string;
    fullText: string;
    none: string;
    forceRag: string;
    forceRagTooltip: string;
    useMultiAgentSystem: string;
    useMultiAgentTooltip: string;
    systemPrompt: string;
    systemPromptTooltip: string;
    useCurrentDocumentContext: string;
    useCurrentSearchResultsContext: string;
    dave: string;
    you: string;
    contextSources: string;
    relevantPassages: string;
    fullDocument: string;
    hidePassages: string;
    fullDocumentSections: string;
    fullDocumentNote: string;
    searchingDocuments: string;
    generating: string;
    thankYouRating: string;
    rateConversation: string;
    document: string;
    conversationRatedSuccessfully: string;
    errorRatingConversation: string;
    errorGeneratingResponse: string;
    showPrompt: string;
    hidePrompt: string;
    notAllowed: string;
    notAllowedDescription: string;
    devModeNotAllowed: string;
    devModeNotAllowedDescription: string;
  };
  document: {
    typeFilterAll: string;
    documentNotFound: string;
    notAuthorized: string;
    noLinks: string;
    annotationLinkTooltip: {
      noLink: string;
    };
    clustersUpdated: string;
    selectionOverlaps: string;
    swapClusters: string;
    candidateAdded: string;
    resourceLinkPlaceholder: string;
    typePlaceholder: string;
    deleteAnnotationSetConfirm: string;
    toolbar: {
      logout: string;
      backToDocuments: string;
      save: string;
      saving: string;
      saved: string;
      retry: string;
      saveError: string;
      lastSaved: string;
      justNow: string;
      minuteAgo: string;
      minutesAgo: string;
      hourAgo: string;
      hoursAgo: string;
      dayAgo: string;
      daysAgo: string;
      lastSavedAt: string;
      savingTooltip: string;
      savedTooltip: string;
      errorTooltip: string;
      unsavedChanges: string;
      leaveTitle: string;
      leaveMessage: string;
      leaveYes: string;
      leaveNo: string;
      leaveCancel: string;
      leaveSaveFailed: string;
      label: string;
      highlight: string;
      erase: string;
      filter: string;
      type: string;
      typeFilter: {
        searchPlaceholder: string;
        removeAll: string;
        reset: string;
        noResults: string;
        newTypePlaceholder: string;
        newTypeConfirm: string;
      };
    };
    annotationTypeMenu: {
      title: string;
      addType: string;
    };
    subToolbar: {
      anonimize: string;
      deAnonimize: string;
      annotationSet: {
        label: string;
        new: string;
      };
      types: {
        label: string;
      };
    };
    leftSidebar: {
      actionsTooltips: {
        clusters: string;
        annotationDetails: string;
        settings: string;
      };
      clustersContent: {
        alphabeticalOrder: string;
        mentionOrder: string;
        title: string;
        description: string;
        mentions: string;
        edit: string;
        searchPlaceholder: string;
        collapseAll: string;
        orderBy: string;
        moveMentions: string;
        noResults: string;
        backToEntities: string;
        helpButtonLabel: string;
        helpTitle: string;
        helpIntro: string;
        helpMentionsGrouped: string;
        helpBuiltFromAnnotations: string;
        helpGroupedByType: string;
        helpAnnotating: string;
        helpExamplesTitle: string;
        helpExampleSameEntity: string;
        helpExampleNewType: string;
        helpExampleNewEntity: string;
        helpExampleJoin: string;
      };
      annotationDetailsContent: {
        title: string;
        description: string;
        empty: string;
        context: string;
        type: string;
        link: string;
        otherCandidates: string;
        editLinks: string;
        searchType: string;
        noTypes: string;
        noPrimaryLink: string;
        noCandidates: string;
      };
      settingsContent: {
        title: string;
        description: string;
        addType: string;
        deleteType: string;
        empty: string;
      };
    };
    modals: {
      addType: {
        title: string;
        description: string;
        typeNameInput: string;
        typeNamePlaceholder: string;
        subClassOf: string;
        subtypePlaceholder: string;
        alreadyExists: string;
        colorInput: string;
        btnConfirm: string;
        btnCancel: string;
      };
      deleteType: {
        title: string;
        description: string;
        btnConfirm: string;
        btnCancel: string;
      };
      addAnnotationSet: {
        title: string;
        description: string;
        nameInput: string;
        presetInput: string;
      };
      editAnnotation: {
        title: string;
        description: string;
        primaryLink: string;
        otherCandidates: string;
        addLink: string;
        context: string;
        type: string;
        typeDescription: string;
        links: string;
        linksDescription: string;
        searchLink: string;
        addCandidate: {
          btn: string;
          title: string;
          description: string;
          resourceLink: string;
          resourceLinkPlaceholder: string;
          candidateTitle: string;
          candidateTitlePlaceholder: string;
          candidateDescription: string;
          setAsPrimary: string;
          add: string;
        };
        btnConfirm: string;
        btnCancel: string;
      };
    };
    editClusters: string;
    modifyClusters: string;
    sourceCluster: string;
    selectCluster: string;
    destinationCluster: string;
    selectAll: string;
    save: string;
    cancel: string;
    create: string;
    emptyPreset: string;
    linksInfo: string;
    otherCandidates: string;
    newEntityMessage: string;
    tag: string;
    search: string;
    noUpdatePermission: string;
  };
  search: {
    facets: {
      deAnonymize: string;
      anonymize: string;
      deAnonymizeTooltip: string;
      anonymizeTooltip: string;
    };
    documents: string;
    results: string;
    for: string;
    resultsFor: string;
    loadMore: string;
    loadLess: string;
    filter: string;
    findFilter: string;
    noMatchingFilters: string;
    clearAllFilters: string;
    searchFilter: string;
    removeAll: string;
    collapseAll: string;
    byFacet: string;
    filtersTitle: string;
    searchDocuments: string;
    addDocuments: string;
    noDocuments: string;
    findFacet: string;
    showLess: string;
    showMore: string;
    searchHelpButtonLabel: string;
    searchHelpTitle: string;
    searchHelpIntro: string;
    searchHelpExactMatchTitle: string;
    searchHelpExactMatchBody: string;
    searchHelpExcludeTitle: string;
    searchHelpExcludeBody: string;
    searchHelpCombinedTitle: string;
    searchHelpCombinedBody: string;
    searchHelpTypoTitle: string;
    searchHelpTypoBody: string;
    searchHelpPartialTitle: string;
    searchHelpPartialBody: string;
    searchHelpClose: string;
    sidePanel: {
      ribbonLabel: string;
      chat: string;
      filters: string;
      entities: string;
      resizeHandle: string;
    };
  };
  settings: {
    title: string;
    subtitle: string;
    language: {
      label: string;
      description: string;
      selectPlaceholder: string;
      english: string;
      italian: string;
    };
    llmConfig: {
      title: string;
      description: string;
    };
    generalSettings: {
      title: string;
      description: string;
    };
    adminPanel: {
      title: string;
      description: string;
    };
    annotationConfig: {
      title: string;
      header: string;
      buttons: {
        new: string;
        update: string;
        saveAs: string;
      };
      configSelector: {
        label: string;
        placeholder: string;
        activeSuffix: string;
        setActive: string;
        delete: string;
        activeNote: string;
      };
      description: string;
      addService: {
        title: string;
        nameLabel: string;
        namePlaceholder: string;
        uriLabel: string;
        uriPlaceholder: string;
        typeLabel: string;
        createButton: string;
        creating: string;
        note: string;
      };
      availableServices: {
        title: string;
        loading: string;
        count: string;
        edit: string;
        delete: string;
      };
      pipeline: {
        title: string;
        description: string;
        slotLabel: string;
        selectImpl: string;
        clear: string;
        chooseService: string;
        notSelected: string;
        noServices: string;
        previewLabel: string;
        noService: string;
        quickAdd: string;
        prefillButton: string;
        prefillModalTitle: string;
        prefillModalContent: string;
        createSelectButton: string;
        createSelectModalTitle: string;
        namePlaceholder: string;
        uriPlaceholder: string;
        validationWarning: string;
        successMessage: string;
      };
      preview: {
        title: string;
      };
      saveModal: {
        updateTitle: string;
        saveTitle: string;
        nameLabel: string;
        namePlaceholder: string;
        updateNote: string;
        setActiveLabel: string;
        createNoteActive: string;
        createNoteInactive: string;
      };
      messages: {
        signInRequired: string;
        nameRequired: string;
        serviceCreated: string;
        serviceDeleted: string;
        serviceUpdated: string;
        configUpdated: string;
        configSaved: string;
        configCreated: string;
        configActivated: string;
        configDeleted: string;
        configLoaded: string;
        newConfigStarted: string;
        createFailed: string;
        deleteFailed: string;
        updateFailed: string;
        saveFailed: string;
        activateFailed: string;
        loadFailed: string;
      };
    };
  };
  settingsLLM: {
    breadcrumb: string;
    title: string;
    subtitle: string;
    infoBox: {
      title: string;
      content: string;
    };
    switch: {
      label: string;
      help: string;
    };
    alertBox: {
      title: string;
      content: string;
    };
    form: {
      baseURL: {
        label: string;
        placeholder: string;
        help: string;
      };
      apiKey: {
        label: string;
        placeholder: string;
        help: string;
      };
      model: {
        label: string;
        placeholder: string;
        help: string;
      };
      enableMessageHistory: {
        label: string;
        help: string;
      };
    };
    generationDefaults: {
      title: string;
      description: string;
      systemPrompt: string;
      systemPromptHelp: string;
      temperature: string;
      temperatureHelp: string;
      maxTokens: string;
      maxTokensHelp: string;
      topP: string;
      topPHelp: string;
      topK: string;
      topKHelp: string;
      frequencyPenalty: string;
      frequencyPenaltyHelp: string;
      thinkingEffort: string;
      thinkingEffortHelp: string;
      resetToDefaults: string;
    };
    test: {
      button: string;
      testing: string;
      success: string;
      failed: string;
      response: string;
    };
    buttons: {
      save: string;
      saving: string;
      clear: string;
      success: string;
    };
    proTip: {
      title: string;
      content: string;
    };
    messages: {
      enableCustom: string;
      fillRequired: string;
      confirmClear: string;
      saveFailed: string;
      clearFailed: string;
      testFailed: string;
    };
  };
  common: {
    loading: string;
    showNames: string;
    hideNames: string;
    toolbar: {
      back: string;
      browseDocs: string;
      logout: string;
      login: string;
      browseEntities: string;
      manageTaxonomy: string;
      annotationConfig: string;
      settings: string;
    };
  };
  admin: {
    title: string;
    subtitle: string;
    notAuthorized: string;
    notAuthorizedDescription: string;
    nav: {
      permissions: string;
      users: string;
    };
    permissions: {
      title: string;
      description: string;
      actionLabel: string;
      save: string;
      saving: string;
      saved: string;
      saveError: string;
      sections: {
        collections: string;
        document: string;
        chat: string;
        settings: string;
      };
      actions: {
        create: string;
        update: string;
        delete: string;
        view: string;
        deAnonimize: string;
        canUse: string;
        canDevMode: string;
        llm: string;
        pipeline: string;
      };
      roles: {
        admin: string;
        editor: string;
        viewer: string;
      };
    };
    users: {
      title: string;
      subtitle: string;
      notEnabled: string;
      addUser: string;
      editUser: string;
      deleteUser: string;
      createSuccess: string;
      updateSuccess: string;
      deleteSuccess: string;
      errorCreate: string;
      errorUpdate: string;
      errorDelete: string;
      errorLoad: string;
      confirmPassword: string;
      deleteConfirmTitle: string;
      deleteConfirmDescription: string;
      deleteConfirmOk: string;
      deleteConfirmCancel: string;
      table: {
        email: string;
        name: string;
        roles: string;
        actions: string;
        noRoles: string;
      };
      form: {
        email: string;
        firstName: string;
        lastName: string;
        password: string;
        passwordOptional: string;
        role: string;
        noRole: string;
      };
    };
  };
  clusters: {
    documents: string;
    types: string;
    entities: string;
    mentions: string;
    collectionEmpty: string;
    noEntitiesFound: string;
    selectDocument: string;
    selectType: string;
    selectEntity: string;
    mergeButtonLabel: string;
    modes: {
      byDocument: string;
      wholeCollection: string;
    };
    merge: {
      title: string;
      description: string;
      document: string;
      manualMergeTitle: string;
      mergeAwayCluster: string;
      keepCluster: string;
      suggestionsTitle: string;
      suggestionsSubtitle: string;
      documentSelectionPlaceholder: string;
      entitySelectionPlaceholder: string;
      confirmMerge: string;
      noEntityFound: string;
      noDocumentFound: string;
      suggestions: {
        entity: string;
        type: string;
        mentions: string;
        loadMore: string;
        foundSuggestions: string;
        noSuggestionsFound: string;
        errorMessage: string;
        retryButton: string;
      };
      modal: {
        title: string;
        message: string;
        cancel: string;
        confirm: string;
        merging: string;
      };
      toast: {
        successTitle: string;
        successMessage: string;
        failTitle: string;
        failMessage: string;
        failMessageWithClusters: string;
      };
    };
  };
};
