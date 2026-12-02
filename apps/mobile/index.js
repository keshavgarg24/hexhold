// The compatibility shim must run before any code that reads text, such as the hexagon library.
import './src/polyfills';
import 'expo-router/entry';
