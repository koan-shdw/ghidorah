// What went wrong, in the app's own words: a refused request without the wrapping Electron and JavaScript put around
// it ("Error: Error invoking remote method 'app': Error: …"). The one clean-up for every window (2026-12-28): it was
// written out in 52 places in two versions, one of which left "Error:" in front.
export const errorText=(error:unknown)=>String(error).replace(/^Error: /,'').replace(/^Error invoking remote method 'app': (?:Error: )?/,'');
