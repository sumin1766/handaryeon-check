Pod::Spec.new do |s|
  s.name='CampClipboard'
  s.version='1.0.0'
  s.summary='Copy a spreadsheet as both HTML and tab-separated text.'
  s.license='Private'
  s.author='Handaryeon'
  s.homepage='https://www.handaryeoncamp.space'
  s.source={ :git => 'https://github.com/sumin1766/handaryeon-check.git' }
  s.platforms={ :ios=>'16.4' }
  s.swift_version='5.9'
  s.static_framework=true
  s.dependency 'ExpoModulesCore'
  s.source_files='**/*.swift'
  s.pod_target_xcconfig={'DEFINES_MODULE'=>'YES'}
end
