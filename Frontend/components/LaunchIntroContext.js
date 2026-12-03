import {createContext,useContext} from 'react';
export const LaunchIntroContext=createContext(false);
export const useLaunchIntro=()=>useContext(LaunchIntroContext);
