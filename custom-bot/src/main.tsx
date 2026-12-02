import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './style.css';
class Boundary extends React.Component<{children:React.ReactNode},{error:boolean}>{state={error:false};static getDerivedStateFromError(){return {error:true}}render(){return this.state.error?<main className="auth-page"><h1>Die Ansicht konnte nicht geladen werden.</h1><p>Bitte lade die Seite neu. Gespeicherte Daten bleiben erhalten.</p><button onClick={()=>location.reload()}>Neu laden</button></main>:this.props.children}}
createRoot(document.getElementById('root')!).render(<React.StrictMode><Boundary><App/></Boundary></React.StrictMode>);
