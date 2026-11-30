import {randomInt,createHash} from 'node:crypto';
import {modes} from './public/seed.js';
export const modeNames=modes.map(m=>m.name);
export const hash=s=>createHash('sha256').update(s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu,'')).digest('hex');
export function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
export function make(mode,text,options,answer,explanation,art=null,source='bank',imagePrompt=null){return {id:hash(text),mode,text,options,answer,explanation,art,source,imagePrompt}}
export const seeds=modes.flatMap((m,i)=>m.q.map(q=>make(i,q[0],q[1],q[2],q[4],q[3])));
const places=[['कुतुब मीनार','दिल्ली'],['गेटवे ऑफ इंडिया','मुंबई'],['चारमीनार','हैदराबाद'],['स्वर्ण मंदिर','अमृतसर'],['मैसूर पैलेस','मैसूर'],['सांची स्तूप','मध्य प्रदेश'],['कोणार्क सूर्य मंदिर','ओडिशा'],['काजीरंगा राष्ट्रीय उद्यान','असम'],['गिर राष्ट्रीय उद्यान','गुजरात'],['अजंता की गुफाएं','महाराष्ट्र'],['विक्टोरिया मेमोरियल','कोलकाता'],['रॉक गार्डन','चंडीगढ़'],['मीनाक्षी मंदिर','मदुरै'],['बड़ा इमामबाड़ा','लखनऊ']];
const foods=[['अप्पम','केरल'],['मिसल पाव','महाराष्ट्र'],['पुट्टू','केरल'],['खांडवी','गुजरात'],['पोंगल','तमिलनाडु'],['छोले भटूरे','पंजाब'],['लाल मांस','राजस्थान'],['पखाला भात','ओडिशा'],['रोगन जोश','जम्मू और कश्मीर']];
const facts=[['भारत के पहले राष्ट्रपति कौन थे?','डॉ. राजेंद्र प्रसाद',['जवाहरलाल नेहरू','डॉ. राधाकृष्णन','सरदार पटेल']],['भारत का राष्ट्रीय पक्षी?','मोर',['तोता','कबूतर','गौरैया']],['भारत का राष्ट्रीय फूल?','कमल',['गुलाब','चमेली','गेंदा']],['भारत का स्वतंत्रता दिवस?','15 अगस्त',['26 जनवरी','2 अक्टूबर','14 नवंबर']],['भारत में शिक्षक दिवस कब मनाया जाता है?','5 सितंबर',['14 नवंबर','15 अगस्त','2 अक्टूबर']],['भारत का राष्ट्रीय जलीय जीव?','गंगा नदी डॉल्फिन',['नीली व्हेल','मगरमच्छ','समुद्री कछुआ']]];
for(const [item,loc] of places){let group=places.filter(x=>(['मध्य प्रदेश','ओडिशा','असम','गुजरात','महाराष्ट्र'].includes(x[1]))===(['मध्य प्रदेश','ओडिशा','असम','गुजरात','महाराष्ट्र'].includes(loc))).map(x=>x[1]);let opts=shuffle([loc,...shuffle([...new Set(group)].filter(x=>x!==loc)).slice(0,3)]);seeds.push(make(0,`${item} कहाँ स्थित है?`,opts,opts.indexOf(loc),`${item} — ${loc}`))}
for(const [food,state] of foods){const opts=shuffle([state,...shuffle([...new Set(foods.map(x=>x[1]))].filter(x=>x!==state)).slice(0,3)]);seeds.push(make(1,`${food} विशेष रूप से किस क्षेत्र के भोजन से जुड़ा है?`,opts,opts.indexOf(state),`${food} — ${state}`))}
for(const [q,a,other] of facts){let opts=shuffle([a,...other]);seeds.push(make(2,q,opts,opts.indexOf(a),a))}
export function procedural(mode,n=randomInt(1000000)){
 const a=2+(n%97), b=2+(Math.floor(n/97)%89), c=1+Math.floor(n/8633);let q,ans,exp;
 if(mode===0){q=`एक काल्पनिक भारत यात्रा में पहले ${a} km, फिर ${b} km और अंत में ${c} km चले। कुल कितनी दूरी तय हुई?`;ans=a+b+c;exp=`${a} + ${b} + ${c} = ${ans} km`}
 else if(mode===1){q=`एक देसी रसोई में ${a} थालियों के लिए प्रति थाली ${b} ग्राम चावल चाहिए। और ${c} ग्राम अतिरिक्त चाहिए। कुल कितने ग्राम चावल चाहिए?`;ans=a*b+c;exp=`${a} × ${b} + ${c} = ${ans} ग्राम`}
 else if(mode===2){const year=1900+(n%100),later=year+b;q=`भारत के इतिहास की एक टाइमलाइन में ${year} से ${later} तक कितने वर्ष हैं, यदि उसके बाद ${c} वर्ष और जोड़ें?`;ans=b+c;exp=`${later} − ${year} + ${c} = ${ans}`}
 else{let price=a*10,qty=b,budget=price*qty+c*10;q=`काल्पनिक खरीदारी: ₹${budget} के बजट में ₹${price} प्रति वस्तु की ${qty} वस्तुएं खरीदीं। कितना बचा?`;ans=c*10;exp=`₹${budget} − ₹${price*qty} = ₹${ans}`}
 const unit=[' km',' ग्राम',' वर्ष',' रुपये'][mode];let opts=shuffle([ans,ans+1,ans+3,ans+7].map(x=>x+unit));return make(mode,q,opts,opts.indexOf(ans+unit),exp,null,'procedural');
}
export function validAI(mode,x){if(!x||typeof x.question!=='string'||x.question.length<10||x.question.length>250||!Array.isArray(x.options)||x.options.length!==4||!x.options.every(o=>typeof o==='string'&&o.length>0&&o.length<=100)||new Set(x.options.map(hash)).size!==4||!Number.isInteger(x.answerIndex)||x.answerIndex<0||x.answerIndex>3||typeof x.explanation!=='string'||!x.explanation||x.explanation.length>400)return null;return make(mode,x.question,x.options,x.answerIndex,x.explanation,null,'ai',typeof x.imagePrompt==='string'?x.imagePrompt.slice(0,400):null)}
