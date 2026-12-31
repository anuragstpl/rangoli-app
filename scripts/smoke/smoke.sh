#!/usr/bin/env bash
# Smoke test on an emulator: today's screen, the morning puzzle half drawn, a hint, the noon
# puzzle drawn to the end (it blooms), back to today.
PKG=com.anuragstpl.rangoli
source "$(dirname "$0")/${SMOKE_HEAD:-head.sh}"
shot 01-today
connect
js "JSON.stringify({banner: getComputedStyle(document.documentElement).getPropertyValue('--banner'), top: getComputedStyle(document.documentElement).getPropertyValue('--top'), text: __g.text().slice(0,80)})"
js "__g.play({tier: 0}, 0.5, 120)"
js "(async()=>{ await __p.hint(); await new Promise(r=>setTimeout(r,800)); return document.querySelector('#btn-hint').innerText })()"
shot 02-drawing
js "__g.play({tier: 1}, 1, 80)"
js "(async()=>{ await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,200)})()"
shot 03-bloom
js "(async()=>{__g.go.title(); await new Promise(r=>setTimeout(r,3000)); return __g.core('state',{today: __g.today()})})()"
shot 04-today
finish
