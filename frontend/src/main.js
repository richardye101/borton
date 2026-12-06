import { mount } from 'svelte';
import App from './App.svelte';
import './lib/design/tokens.css';
import './app.css';
mount(App, { target: document.getElementById('app') });
