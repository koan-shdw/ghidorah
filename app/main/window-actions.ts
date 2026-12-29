// What each window other than the main one may ask the app to do, in one place (2026-12-28). appRequest (main.ts) and
// the window requests (windows.ts) refuse anything not listed here, then apply the action's own check. A chat's own
// window shows the chat the main window shows, so every action that view sends is on a chat-window list below or on
// mainWindowOnly with its reason: tests/window-actions.test.ts fails when one is on neither, and when a list or the
// preload names an action the app has no handler for. Before this, each list lived in its branch of appRequest and a
// new button worked in the main window and was refused in a chat's own window (handover, 2026-12-28).

/** Handled before any window's own rules: voice, the line of voices, the Room and reading aloud belong to every window. */
export const everyWindow=['voiceOpen','voicesOpen','roomOpen','voicesSpeakReplies','workspaceDraft','speakStart','speakStop','roomPlay','roomSay'];
/** Also every window's: any action whose name starts with one of these. */
export const everyWindowPrefixes=['line'];

export const chatWindow={
 /** Allowed when args.chatId is the window's chat. */
 ownChat:['correctGroup','submit','sideAnswerTell','sideAnswerAsk','sideAnswerClose','draft','modelSelection','modelLock','compactModel','selectorModel','effort','attachmentAdd','attachmentRemove','openMainChat','addModel','removeModel','goalSet','goalPause','goalResume','goalClear','sideChatKeep','sideChatDiscard','sideChatSend','reviewDraft','dictationStart','contextSettings','exportChat','contextInfo','contextGenerate','contextCancel','contextApply','contextReset','checkpointPreview','branchMessage','workspaceGit','workspaceGitCancel','shareSummary','shareToProject','publishPreview','handoverCheck','handoverPush','handoverClose','handoverChipHide'],
 /** Allowed as they are: they change nothing that belongs to one chat. */
 free:['favouriteModel','decisionEngine','link','refreshUsage','openConnections','openPlugins','restart','dictationWarm','dictationAudio','dictationFinish','dictationCancel'],
 /** Allowed with a check of their own, written in appRequest. */
 checked:['state','window','chatFiles','sideChatOpen','handoverStart','checkpointRestore','sidebarChat','stop','openJob','workspaceList','workspaceRead','workspaceSave','workspaceChanges','terminalList','terminalOpen','terminalRead','terminalWrite','terminalResize','terminalClose','previewState','previewOpen','previewAction','previewLayout','previewBrowser','mode','approve','answer','chooseTurnModel','cancelQueued','sendPaused','sendNow','chatLink','toolResult','backgroundStop','backgroundRefresh','pageOpen','pageNotesSend','pageNotesDismiss','shareAiApprove','shareNotesSend','shareDismiss','shareOpen','shareRedraft'],
};
export const chatWindowActions=new Set([...chatWindow.ownChat,...chatWindow.free,...chatWindow.checked]);

/** An app's own window (2026-12-29): the chat list of one app beside the chat it shows. These are answered by
 *  appWindowRequest (windows.ts), each with its check there; any other action is the shown chat's, under the
 *  chat-window lists above. */
export const appWindow={
 /** The window itself, and which of the app's chats it shows. */
 own:['state','window','appWindowChat'],
 /** Allowed when args.chatId is a chat of the window's app. */
 appChat:['sidebarChat','exportChat','openChatWindow','savedAppLink'],
 /** Allowed as they are: sidebar folders and the list's settings are every window's, and a new chat joins the app. */
 free:['sidebarGroup','sidebarSettings','workspaceExplorer','addProject'],
 /** The app's page. Allowed when the action names the window's app (or one of its to-dos or updates). */
 ownApp:['savedAppSave','savedAppRepositories','savedAppMap','savedAppSummarize','savedAppSummaryStop','savedAppTodo','savedAppTodoStart','savedAppWatchSave','savedAppWatchSuggest','savedAppWatchRun','savedAppWatchStop','savedAppWatchSeen','savedAppIdea','savedAppIdeaOpen','savedAppIdeasStart','savedAppIdeasTodo'],
};
export const appWindowActions=new Set([...appWindow.own,...appWindow.appChat,...appWindow.free,...appWindow.ownApp]);
/** Actions the chat list and the app's page also send that an app's window leaves to the main window, each with why. */
export const appWindowNot:Record<string,string>={
 savedAppGroup:"App folders: the Apps tiles, which an app's window does not show.",
 savedAppRemove:'Removing an app: the Apps tiles.',
 openAppWindow:"Opening an app's window: the Apps tiles.",
 group:"A word in the chat list (a folder's menu), not the action.",
};

/** A model job's window (one model of a group answer). Each has its check in appRequest. */
export const jobWindowActions=new Set(['state','window','cancelQueued','stop','draft','correctJob','openParent','shareSummary','shareToProject','chatLink','toolResult','pageOpen','backgroundStop','backgroundRefresh','approve','answer','chatFiles','chooseTurnModel']);
/** An agent's window. Each has its check in agentWindowRequest. */
export const agentWindowActions=new Set(['state','chatFiles','window','approve','answer','chatLink','toolResult','openParent','pageOpen','backgroundStop']);
/** A Workspace tool's window (Files, Changes, Terminal, Preview, Plan, Tasks). Each has its check in workspaceWindowRequest. */
export const workspaceWindowActions=new Set(['state','openJob','chatFiles','approve','chatLink','toolResult','window','workspaceWindowOpen','workspaceWindowReturn','workspaceList','workspaceRead','workspaceSave','workspaceChanges','terminalList','terminalOpen','terminalRead','terminalWrite','terminalResize','terminalClose','workspaceGit','workspaceGitCancel','reviewDraft','publishPreview','previewState','previewOpen','previewAction','previewLayout','previewBrowser']);

/** Actions a file of the chat view also sends that stay with the main window, each with why. */
export const mainWindowOnly:Record<string,string>={
 workspaceWindowOpen:'Popping a Workspace tool out of a chat window is not built: a tool window returns to the main window.',
 workspaceWindowReturn:'The same: tool windows belong to the main window.',
 defaultModel:'The models every new chat starts with: Settings › Models.',
 savedAppSave:"An app's own voice: the app's page.",
 shareSetup:'Settings › Sharing.',shareAccount:'Settings › Sharing.',shareCheck:'Settings › Sharing.',sharePassword:'Settings › Sharing.',pagesOpen:'Settings › Sharing.',
 inspectWork:'Work review, which no window shows now (snapshot sends none).',
 group:'A word in the chat view, not the action: chats move between groups in the sidebar.',
 subscriptions:'The name of a Settings page in the chat view, not the action: Settings › Subscriptions.',
};
/** Actions a file of the chat view sends only when it is another window: a model job's or an agent's. */
export const sentByOtherWindows:Record<string,string>={
 correctJob:"A model job's window (SideJob, not ordinary): its correction box.",
 openParent:"A model job's window and an agent's (AgentView, alone): back to the chat they belong to.",
};
