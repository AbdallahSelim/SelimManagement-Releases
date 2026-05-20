module.exports = async function(configuration, packager) {
  console.log('Skipping code signing for', configuration.path);
  return true;
};
