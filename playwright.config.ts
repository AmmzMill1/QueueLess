import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser', workers:1, timeout:60000,
 use:{baseURL:process.env.QUEUELESS_E2E_ORIGIN??'http://localhost:3310',
   launchOptions:process.env.QUEUELESS_BROWSER?{executablePath:process.env.QUEUELESS_BROWSER}:undefined},
 webServer:process.env.QUEUELESS_E2E_ORIGIN?undefined:{
   command:'node node_modules/tsx/dist/cli.mjs tests/serve.mts',url:'http://localhost:3310',timeout:90000,stdout:'pipe',stderr:'pipe'
 }
});
