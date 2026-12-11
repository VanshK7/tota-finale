/* A reply may promise a save only once its own turn has actually saved. */
const PROMISE = /\b(?:(?:i['’]ll|i will)\s+(?:remember|save|note|keep (?:that|this) in mind)|(?:i(?:['’]ve| have)\s+(?:saved|noted|remembered)|i saved|i noted)\b|(?:yaad|yad)\s+(?:rakh\s+li(?:ya|yaa)|rakh(?:u|oo|o)(?:n)?g[ai]|rakh\s*l(?:u|oo)(?:n)?g[ai]|kar\s*l(?:u|oo)(?:n)?g[ai])|note\s+kar\s+l(?:u|oo)(?:n)?g[ai])\b|(?:याद\s+रख\s+लिया|(?:नोट|दर्ज)\s+कर\s+लिया)|(?:याद|नोट|दर्ज)\s+(?:रख|कर|लिख)(?:\s+(?:रख|कर|ले|लूँ|लू))?\s*(?:ूँ|ूं|ू|े)?(?:गा|गी|गे)/iu;
export function withoutMemoryPromise(text: string): string {
  return (text.match(/[^.!?।…]+[.!?।…]*/gu) || []).filter((sentence) => !PROMISE.test(sentence)).join('').trim();
}
