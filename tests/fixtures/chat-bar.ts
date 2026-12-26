// How a desktop test reaches the chat's controls since they moved (Koan 2026-11-19): the + menu and the Options menu
// inside the message box, and the Workspace switch in the chat's title bar. `scope` is a page or a region of one.
import type {Locator,Page} from 'playwright';

type Scope=Page|Locator;
const press=(target:Locator)=>target.first().evaluate((element:HTMLElement)=>element.click());

/** Opens the chat's Options menu (View, Send now, Wake-ups, RLM history, Auto-compact, Speak replies, Connections)
 * if it is closed, so its controls can be seen and clicked. */
export async function chatOptions(scope:Scope){
 const menu=scope.locator('details.chat-options').first();await menu.waitFor({state:'attached'});
 if(!await menu.evaluate((element:HTMLDetailsElement)=>element.open))await press(menu.locator('summary'));
 return menu;
}
/** Closes the Options menu again. */
export async function closeChatOptions(scope:Scope){
 const menu=scope.locator('details.chat-options').first();
 if(await menu.evaluate((element:HTMLDetailsElement)=>element.open))await press(menu.locator('summary'));
}
/** Picks a row of the message box's + menu: 'Attach files', 'Skills and commands', 'Side chat', 'Voice helper', 'Add a model'. */
export async function addMenu(scope:Scope,row:string){
 const add=scope.getByLabel('Add',{exact:true}).first();await add.waitFor();
 if(await add.getAttribute('aria-expanded')!=='true')await press(add);
 await press(scope.getByRole('menuitem',{name:row,exact:true}));
}
/** The chat's view as its Options menu shows it: 'normal', 'thinking' or 'verbose'. Readable while the menu is closed. */
export function chatView(scope:Scope){return scope.locator('.chat-view-tabs [aria-pressed=true]').first().evaluate((element:HTMLElement)=>(element.textContent||'').trim().toLowerCase());}
/** Sets the chat's view from its Options menu. */
export async function setChatView(scope:Scope,view:'normal'|'thinking'|'verbose'){await press(scope.locator('.chat-view-tabs button').filter({hasText:new RegExp('^'+view+'$','i')}));}

const tools={files:'Files',changes:'Changes',terminal:'Terminal',preview:'Preview'} as const;
/** Opens the Workspace panel from the title bar's switch if it is closed. 'plan' and 'tasks' are cards of the
 * panel's first page, Home; the other four are tools, opened by their button on the panel's rail. */
export async function openWorkspace(scope:Scope,view:'plan'|'tasks'|keyof typeof tools){
 const button=scope.getByRole('button',{name:'Workspace',exact:true}).first();await button.waitFor();
 if(await button.getAttribute('aria-pressed')!=='true')await press(button);
 const page='page' in scope?scope.page():scope,panel=page.getByRole('complementary',{name:'Workspace',exact:true});await panel.waitFor();
 const rail=panel.locator('.dk-rail'),at=view in tools?rail.locator('[data-open="'+view+'"]'):rail.locator('[data-page="home"]');await at.waitFor();
 if(await at.getAttribute('aria-pressed')!=='true')await press(at);
 if(!(view in tools))await panel.locator('.dk-scroll [data-section="plan"]').waitFor();
}
/** Picks a row of the Workspace bar's menu: 'Detach Files to a pane', 'Pop out Files to a window', 'Move this pane…'. */
export async function workspaceMenu(scope:Scope,row:string){
 const page='page' in scope?scope.page():scope,panel=page.getByRole('complementary',{name:'Workspace',exact:true});
 // A row that is off while the tool loads or saves is waited for: a press on it would do nothing.
 await press(panel.getByRole('button',{name:'Workspace menu',exact:true}));const item=page.getByRole('menuitem',{name:row,exact:true,disabled:false});await item.first().waitFor();await press(item);
}
/** Opens a pane's Arrange dialog from its own bar's menu: the main chat's and a chat pane's Chat menu, the
 * Workspace's menu, or a model's or detached tool's Pane menu. `pane` is the pane's region. */
export async function arrangePane(pane:Locator){
 const menu=pane.getByRole('button',{name:/^(Chat menu|Workspace menu|Pane menu)$/}).first();await menu.waitFor();
 await press(menu);await press(pane.page().getByRole('menuitem',{name:'Move this pane…',exact:true}));
}
/** Picks a model for the next message by its chip. */
export async function pickModel(scope:Scope,label:string){await press(scope.locator('.model-tab').filter({hasText:label}));}
/** Opens a model chip's right-click menu, at the chip, and returns its item, such as 'Remove from chat'. */
export async function modelMenuItem(scope:Scope,model:string,item:string|RegExp){
 const page='page' in scope?scope.page():scope,chip=scope.locator('.model-pill:not(.jev)').filter({hasText:model}).first();
 const at=await chip.evaluate((element:HTMLElement)=>{const box=element.getBoundingClientRect();return {clientX:Math.round(box.left+box.width/2),clientY:Math.round(box.top+box.height/2)};});
 await chip.dispatchEvent('contextmenu',{bubbles:true,cancelable:true,...at});
 return page.getByRole('menuitem',{name:item}).first();
}
/** Removes a model from the chat by its chip's right-click menu (the hover × is gone since 2026-11-19). */
export async function removeModel(scope:Scope,model:string){await press(await modelMenuItem(scope,model,'Remove from chat'));}
